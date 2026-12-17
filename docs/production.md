# Deploy documents.actifyzone.com

GitHub Actions builds and tests two Linux x86-64 images. The VM downloads a small release archive and pulls the images. PostgreSQL runs on your existing VM. Its data survives container replacement. Docker Compose creates a dedicated bridge network for Nginx, Fastify and Gotenberg. Only the web container publishes a port, on loopback.

## Publish a version

After committing your changes, run `sh deploy/release.sh publish v1.2.3` in the checkout with a fresh version. This pushes your current branch and the release tag together. Once GitHub Actions publishes the release, run `sh /opt/pdf-documents/release.sh deploy v1.2.3` on the VM. For an older installation, copy `deploy/release.sh` to `/opt/pdf-documents/release.sh` once.

Commit the application and deployment files together, push your branch, and tag the commit you intend to release. For example, push a fresh tag with `git tag v1.0.0` and `git push origin v1.0.0`. GitHub Actions needs permission to publish packages and create releases. It runs tests, builds both images, migrates a test database, and checks a real PDF through Nginx before publishing to GHCR. Use a new tag for each release.

## Prepare the VM once

1. Install Docker Engine with the Compose v2 plugin, Nginx, and the GitHub CLI (`gh`). Point the DNS record for `documents.actifyzone.com` to the VM and provision its HTTPS certificate.
2. Create a dedicated PostgreSQL login and database using the [setup instructions](setup.md). Configure PostgreSQL to accept the app login from the Docker bridge subnet on a host interface reachable by the containers. The supplied URL uses `host.docker.internal`, mapped to Docker's host gateway. Check the network subnet with `docker network inspect pdf-documents_default` after Compose creates it. Restrict database access to the required network and login.
3. Give the deploy account a working directory such as `/opt/pdf-documents`. For a private repo, authenticate `gh` for read access and use `docker login ghcr.io` with a credential that can read the two packages.
4. In that directory download the published archive. Substitute your released tag throughout.

```sh
export PDF_VERSION=v1.0.0
gh release download "$PDF_VERSION" --repo sk-py/dynamic_pdfs --pattern pdf-deploy.tar.gz --clobber
tar -xzf pdf-deploy.tar.gz
install -m 600 .env.example .env
```

Edit `.env`. Set the database password (URL-encoded). Master admins manage host origins and backend keys inside the editor. Set `CRM_VALIDATE_TOKEN_URL` only if using the temporary CRM adapter. The registered frontend origins also apply to cross-origin browser requests. Java integrations use server-side service keys.

## Start the release

For the temporary CRM adapter, pair the validator URL with its registered application ID. For example, set `CRM_ADAPTER_APP_ID=crm-test` when the test validator returns company IDs mapped under `crm-test`. The default is `crm`. Recreate the API container after changing this setting.

```sh
sh deploy.sh "$PDF_VERSION"
docker compose -f compose.prod.yml run --rm migrate node scripts/import-templates.mjs
```

The script pulls images, applies migrations, starts the services and checks the API through Nginx. A failed migration stops the script. The separate import loads the initial source templates on a fresh installation. For existing JSON data, mount the file read-only at `/workspace/apps/render-api/db.json` on the import command using `run --rm -v /absolute/path/db.json:/workspace/apps/render-api/db.json:ro migrate node scripts/import-templates.mjs`.

Install the included `documents.nginx.conf` in the host's enabled Nginx configuration. Adjust the certificate paths if your VM uses another certificate provider. Run `sudo nginx -t && sudo systemctl reload nginx`. The host forwards HTTPS to `127.0.0.1:8080`. The container serves `/embed` and forwards `/api/` to Fastify. Allow this domain in the host frontend's iframe policy.

Check `https://documents.actifyzone.com/api/health` for `{"ok":true}`, then launch the editor from an allowed application and preview an assigned template. The public Java endpoints are `https://documents.actifyzone.com/api/v1/editor/launches` and `https://documents.actifyzone.com/api/render`.

## Register applications

Set `MASTER_ADMIN_PASSWORD` in the VM's `.env` to your chosen private password and deploy this release. Open `https://documents.actifyzone.com/login` and sign in with username `admin`. To change that password later, edit the same variable and run `docker compose -f compose.prod.yml up -d --no-deps --force-recreate --wait api` with the deployed `PDF_VERSION` exported. Leaving it empty disables password login for the initial account.

To give another administrator their own credentials, open **Administration > Master admins**, enter their username and a password of at least 12 characters, and select **Add master admin**. Additional accounts are stored in PostgreSQL with salted password hashes. You can continue using just the initial account. Standalone sessions last up to an hour and are held in page memory. Refreshing the page requires signing in again. The one-time launch-code form remains available under **Use a launch code**.

Open **Administration > Applications**. Select CRM or register a new application ID, enter its exact frontend origins (HTTPS, or HTTP on localhost or 127.0.0.1 for testing), and save. Select **Generate service key** and copy it to the host backend's secret store using your team's secure handoff channel. Each key is displayed once. Replacing or revoking it immediately invalidates the previous key for new backend requests. Existing editor sessions keep their usual expiry. Origin changes apply on the next iframe load.

When upgrading from v1.0.1, existing environment keys continue working until replaced or revoked in the UI. The previous shared origin list appears under CRM initially. Assign each origin to the appropriate application before trimming the CRM list.

## Upgrade

Back up PostgreSQL before applying schema changes. Before the first JWT release, add a random signing secret to the deployment `.env` once:

```sh
grep -q '^EDITOR_JWT_SECRET=.' .env || printf '\nEDITOR_JWT_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
```

Keep this secret across upgrades and share it across API replicas. Changing it expires existing logins. Deploy the new API and editor together with `sh deploy.sh "$PDF_VERSION"` to apply the one-time launch-code migration. Users of the previous release must save their work and sign in again during this upgrade.

For diagnostics, export the deployed `PDF_VERSION` and run `docker compose -f compose.prod.yml ps` or `docker compose -f compose.prod.yml logs --tail 100`. To roll back application containers, use the previous release bundle and tag only when its code supports the current schema. Restore the matching database backup if the schema change is incompatible.
