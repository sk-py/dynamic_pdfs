# Setup and deployment

## Run the whole app locally with Docker

Start Docker Desktop and your existing local PostgreSQL instance. From the repository root, copy the settings once in PowerShell:

```powershell
Copy-Item .env.local.example .env.local
```

In `.env.local`, set `MASTER_ADMIN_PASSWORD` for username `admin` and fill in `DATABASE_URL` with your local database credentials. Startup runs migrations against this database. The example uses `host.docker.internal` to reach PostgreSQL from Docker Desktop. For a separate VM, use its reachable hostname or IP. PostgreSQL must accept connections from the containers. URL-encode special characters in the database password.

```sh
npm run local:up
```

Open **http://localhost:18080/login**. Nginx serves the editor and API at this address. Change `WEB_PORT` if the port is occupied.

Run the same command after editing code to rebuild the local images. The services stay up when the terminal closes. Use `npm run local:logs` to follow logs and `npm run local:down` to stop the stack. For a fresh database, optionally load the starter templates with `npm run local:compose -- run --rm migrate node scripts/import-templates.mjs`.

## 1. Prepare the services

Run commands from the repository root. Use Node 24, npm, PostgreSQL (the local setup uses PostgreSQL 16), and Docker Compose. Allow the API to reach both PostgreSQL and Gotenberg.

For a fresh local PostgreSQL instance on Linux or WSL, create a dedicated login and database. These commands prompt for the password and make the login the database owner.

```sh
sudo -u postgres createuser --pwprompt pdf_templates_app
sudo -u postgres createdb --owner=pdf_templates_app pdf_templates
```

If the database already exists, use its existing connection details. Create or update the ignored file `apps/render-api/.env`. Replace placeholders and URL-encode special characters in the database password.

```dotenv
DATABASE_URL=postgresql://pdf_templates_app:YOUR_PASSWORD@127.0.0.1:5432/pdf_templates
GOTENBERG_URL=http://127.0.0.1:3000
EDITOR_URL=http://localhost:5173/embed
```

## 2. Install and initialize

```sh
npm ci
npm run db:migrate -w apps/render-api
npm run db:import -w apps/render-api
npm run gotenberg
```

Migrations track the database structure. The import copies layouts from the existing JSON store, or uses Invoice and Service Breakdown when the file is absent. It preserves IDs and revisions and skips existing database records. Imported templates become master-admin sources. Review any reported legacy assignments and create the intended company copies in Administration.

The Compose file publishes Gotenberg on loopback port 3000. If the API runs in another container or machine, set `GOTENBERG_URL` to an address reachable from that API.

## 3. Start locally

Run `npm run dev:local-api` and `npm run dev:editor` in separate terminals. Visit **http://localhost:5173**. The API terminal prints a single-use master-admin launch code. Press Enter for a fresh code after 60 seconds. The simulator creates its own temporary CRM service key.

For host integration with a known service key, run `npm run dev:api` in place of the simulator. Configure the host key on both backends. [Host setup](integration.md)

## 4. Configure the deployment

Use the [production Compose guide](production.md) for the tagged images and VM deployment. The instructions below cover a manual installation from source.

| Setting | Where and when | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API runtime and migration job | PostgreSQL connection. Use the company workspace for deployments. |
| `CRM_SERVICE_KEY`, `HR_SERVICE_KEY`, `ECOM_SERVICE_KEY` | API and corresponding host backend | Legacy credentials and local simulation. Production keys are generated in Administration ? Applications. |
| `EDITOR_URL` | API runtime | Full editor address returned at launch, e.g. `https://pdf.example.com/embed`. |
| `VITE_HOST_ORIGINS` | Editor build environment | Comma-separated exact parent origins, e.g. `https://crm.example.com,https://hr.example.com`. Use scheme and optional port, without a path or trailing slash. |
| `HOST`, `PORT` | API runtime | Default `127.0.0.1:4000`. Set `HOST=0.0.0.0` when a separate container needs to connect. |
| `GOTENBERG_URL` | API runtime | Private converter URL. Default `http://localhost:3000`. |
| `CORS_ORIGINS` | API runtime | Exact origins for browser requests sent directly across origins. Same-origin proxy requests need no CORS override. |
| `CRM_VALIDATE_TOKEN_URL` | API runtime, temporary CRM adapter | Set the HTTPS validator for the same environment where the user signed in. The code has a CRM test-environment fallback. |

Set `NODE_ENV=production` for the running API. Install the full workspace dependencies during deployment: the current API start script uses the `tsx` development dependency. Keep server secrets out of the Vite environment.

1. Provision PostgreSQL and start Gotenberg. Run `npm ci` and the migration command from step 2 for each release. Run the import when seeding a database or moving JSON layouts.
2. Set `VITE_HOST_ORIGINS` and run `npm run build -w apps/editor`. Publish `apps/editor/dist` on the editor's HTTPS domain. Rebuild when changing permitted parent origins.
3. Start the API with `npm run start -w apps/render-api` under your service manager. Use a single API instance initially: launch codes and sessions live in process memory. Restarting the API requires users to relaunch the editor.
4. Configure the web server to serve the editor entry point at `/embed`, strip the editor's `/api` prefix when forwarding to Fastify, and send a `frame-ancestors` policy permitting the intended host origins. If the host has a `frame-src` policy, include the editor origin there.

Example Nginx locations inside the editor site's existing HTTPS server block:

```nginx
root /srv/pdf-editor/dist;
add_header Content-Security-Policy "frame-ancestors https://crm.example.com https://hr.example.com" always;

location /api/ {
    client_max_body_size 5m;
    proxy_pass http://127.0.0.1:4000/;
}

location / {
    try_files $uri $uri/ /index.html;
}
```

A host backend can call Fastify directly on its private base URL. Through this example proxy, Fastify's `POST /render` becomes public `POST https://pdf.example.com/api/render`. Use one base URL consistently.

## 5. Check a deployment

1. Call `GET /health` on Fastify. Expect `{"ok":true}`. This checks the API process.
2. Launch from a registered host, open a company copy, and preview it. This exercises the iframe, authentication, database, and PDF converter.
3. Use **View payload** on the copy and call `POST /render` with the matching host credential. Open the returned PDF. A request using another company's ID should return 404.

## Development checks and common issues

- `npm test`, `npm run typecheck`, and `npm run build -w apps/editor` check the code. Set `PDF_TEST_DATABASE_URL` to a test database that allows creation of temporary schemas to run the company workspace test. Set `LIVE_PDF_TEST=1` with Gotenberg running for live workflow conversion. Set `PDF_LAYOUT_CHECK` to an output PDF path for the multi-page layout test. `npm run smoke` writes example PDFs under `apps/render-api/out/`.
- **Opening editor hangs:** Check the actual editor URL, the host origin including its port, the editor's HTML response headers, and the iframe message listener. A successful API preflight only verifies CORS.
- **Administration missing:** Check `DATABASE_URL`, run migrations, restart the API, and relaunch as a verified master admin.
- **Render returns 404:** Use the ID of the company copy, the host-specific company ID, and that app's service key. **502:** Check Gotenberg's health and its address from the API machine.
- **Legacy JSON development:** With `DATABASE_URL` absent, the API uses `apps/render-api/db.json` (override with `PDF_DB_PATH`). This mode stores direct user assignments and supports a single writer process. The company registry and copy-management screens require PostgreSQL. In unconfigured local development, the legacy render route also accepts fixture IDs or inline templates and optionally checks `API_KEY` via `x-api-key`.
