# PDF template editor

Embed one template editor in CRM, HR, and Ecommerce. A master admin designs a source template and assigns an independent copy to a company in a particular application. That company's users can customize the copy according to their permissions. The host backend sends the copy ID and business data to generate a PDF.

| Part | Responsibility |
| --- | --- |
| `apps/editor` | React editor, template library, admin screens, and server-rendered preview |
| `apps/render-api` | Fastify API for identity, access checks, template storage, and PDF generation |
| `packages/schema` | Shared Tiptap document format used by both the editor and the renderer |
| PostgreSQL and Gotenberg | PostgreSQL stores layouts and assignments. Gotenberg prints the filled HTML as a PDF. Docker Compose starts Gotenberg. |

## Run locally

Use Node 24, npm, PostgreSQL, and Docker with a running engine. From the repository root:

1. Run `npm ci`. Create a PostgreSQL database and set `DATABASE_URL` in `apps/render-api/.env`.
2. Run `npm run db:migrate -w apps/render-api` and then `npm run db:import -w apps/render-api` to load the initial templates.
3. Run `npm run gotenberg`. In separate terminals run `npm run dev:local-api` and `npm run dev:editor`.
4. Open **http://localhost:5173**, paste the launch code printed by the API, and open **Administration**. Register a company, map its host authority to a role, and assign a template copy.
5. In the library, open the copy, edit it, preview it, and save. **View payload** gives you the request body for `POST /render`.

## Integrate an existing application

The host needs a backend that verifies its signed-in user, a company ID and authority key from that backend, a server-side PDF service key, and a page that can display an iframe. Include user or branch IDs when using individual or branch-specific grants.

The host backend requests a launch code. Its frontend opens the returned editor URL and passes the code when the iframe signals it is ready. To download a PDF, the backend calls `POST /render` with its service key, the **host company ID**, the **company copy ID**, and the record data. Built-in application IDs are `crm`, `hr`, and `ecom`. [Integration walkthrough](docs/integration.md)

## Deploy

Push a version tag to build and publish the editor and API images. On the Linux VM, download the release archive, configure the database and host origins, and run `sh deploy.sh v1.0.0` with your release tag. The VM's Nginx serves HTTPS for `documents.actifyzone.com`. [Production deployment guide](docs/production.md)

## Guides

- [Use the library, company administration, and editor](docs/user-guide.md)
- [Integrate a host frontend and backend](docs/integration.md)
- [API reference with request and response examples](docs/api.md)
- [Set up, deploy, test, and troubleshoot](docs/setup.md)
