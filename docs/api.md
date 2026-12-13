# PDF API reference

Paths below are relative to Fastify (locally `http://127.0.0.1:4000`). Send JSON bodies with `Content-Type: application/json`. The browser editor adds `/api` before these paths when using its same-origin proxy. For example, the editor calls `/api/v1/templates`; Fastify receives `/v1/templates`.

## Credentials

| Caller | Credential |
| --- | --- |
| Host backend issuing a launch or rendering a saved copy | `Authorization: Bearer <host-service-key>` |
| Editor reading or saving templates and previewing drafts | `Authorization: Bearer <editor-session-token>` |
| Master admin using administration endpoints | Same editor session, with the verified `master_admin` role |
| Browser calling the temporary CRM launch adapter | Its existing CRM Bearer token |
| Health check or launch-code exchange | No Bearer token; the exchange requires a valid launch code |

## Launch and session

For standalone password login, send `POST /v1/editor/login` with `{"username":"admin","password":"<your password>"}`. A successful response includes an editor session `token` for Bearer authentication. To sign out, send `POST /v1/editor/logout` with that token. With a password-authenticated master-admin session, use `GET /v1/admin/accounts/` to list additional usernames or `POST /v1/admin/accounts/` with a username and password to create another master admin. The reserved `admin` password is managed through `MASTER_ADMIN_PASSWORD` on the VM.

**POST /v1/editor/launches** — Call from the host backend using its service key.

```json
{"companyId":"17","authorityId":"4","userId":"42","branchId":"east"}
```

The service key determines `appId`. Supply the host company ID and a verified `authorityId` or `role` key. Numeric IDs are accepted for the identity fields and normalized to strings. User and branch IDs are optional in PostgreSQL mode. Ordinary users need a registered company. A trusted developer launch can use the preconfigured `MASTER_ADMIN` authority.

Success (HTTP 200):

```json
{"editorUrl":"https://pdf.example.com/embed","launchCode":"example-one-time-code","expiresInSeconds":60}
```

**POST /api/pdf-editor/launch** — Temporary CRM adapter on Fastify. Accepts the CRM Bearer token and an empty body. Returns the same launch response after verifying the token with CRM. For general host integration, implement the host-side route described in the [integration guide](integration.md).

**POST /v1/editor/session** — The iframe calls this once with `{"launchCode":"example-one-time-code"}`. The response includes `token`, `appId`, `companyId`, `userId`, `role`, and `companyWorkspace`. Use the token for editor requests. An expired or already redeemed code returns 401.

## Generate a PDF

**POST /render** — Use a host service credential. Obtain a working example from **View payload** on an assigned company copy. In this shell example replace both the template ID and business fields with the values for your copy.

```sh
curl --fail-with-body http://127.0.0.1:4000/render \
  -H "Authorization: Bearer $CRM_SERVICE_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"companyId":"17","templateId":"YOUR_COMPANY_COPY_ID","data":{"jobNo":"JOB-42","outletName":"Northside"}}' \
  -o service-report.pdf
```

Success is HTTP 200 with raw PDF bytes and `Content-Type: application/pdf`. On failure the response is JSON. Check the HTTP status before treating the body as a PDF. The request uses the host's company ID and the assigned **copy** ID. Source templates are available for editing and draft preview.

## Library and editor

| Method and path | Request | Successful result |
| --- | --- | --- |
| GET /v1/templates | Editor session | Array of visible rows with `id`, `name`, `revision`, and `payloadPath`. PostgreSQL rows also include `canEdit`, `appId`, and `companyId`. |
| GET /v1/templates/:id | Editor session with access | Saved template, sample data, name, revision, and access information. |
| GET /v1/templates/:id/payload | Editor session with access | Example render body containing `templateId`, `companyId`, and saved sample `data`. |
| POST /v1/templates | Master admin in company workspace; example below | Creates a source and returns `id` and `revision`. |
| PUT /v1/templates/:id | Same fields as create, plus current `revision` | Saves edits and returns `id` and the new revision. Requires edit access. |
| DELETE /v1/templates/:id | Master-admin editor session, empty body | Returns HTTP 204. Deleting a source also deletes its company copies and their grants. Deleting a copy removes that copy and its grants. |
| POST /v1/editor/preview | `{"template":{...},"data":{...}}` with an editor session | Draft PDF bytes. Saving is a separate action. |
| GET /health | No body | `{"ok":true}` |

Example create body:

```json
{
  "name": "Visit summary",
  "template": {
    "body": {
      "type": "doc",
      "content": [{
        "type": "paragraph",
        "content": [
          {"type":"text","text":"Visit for "},
          {"type":"variableChip","attrs":{"key":"customer.name"}}
        ]
      }]
    },
    "page": {"size":"A4","orientation":"portrait"}
  },
  "sample": {"customer":{"name":"Northside"}}
}
```

The editor produces this document JSON for you. `header` and `footer` are optional documents alongside `body`. For a preview, send the `template` object above and use its `sample` value as `data`. Optional page fields include `marginsMm` (top/right/bottom/left), `repeatHeader`, `repeatFooter`, `numbering` (off, number, page, pageNo, total), `numberPosition` (header/footer), `numberAlign` (left/center/right), `watermark`, and `watermarkStyle` (opacity 0–100, tilt −90–90, size 8–200, six-digit hex color). Paper sizes are A4 and Letter. See the [editor guide](user-guide.md) for table and image payloads.

## Master-admin APIs

These endpoints require PostgreSQL and a master-admin editor session. Use **GET /v1/admin/** first. It returns `apps`, `companies`, `links`, `authorities`, `users`, `templates`, and `grants`. A **link ID** is the PDF system's UUID for one registered application-company pair. Use a link ID for assignments and user overrides. Use the host company ID when launching or rendering.

The following examples walk through registering a company and assigning a copy. Replace `LINK_UUID` with the actual link ID from the catalog.

Master admins can register a host with `POST /v1/admin/applications` and body `{"id":"sales","origins":["https://sales.example.com"]}`. Replace its origin list with `PUT /v1/admin/applications/sales/origins` and body `{"origins":[]}` (an empty list clears that application's origins). Issue or replace a service credential with `POST /v1/admin/applications/sales/key` and body `{"revoke":false}`. The response contains a one-time `key`. Send `{"revoke":true}` on the same route to invalidate it.

1. **POST /v1/admin/companies** creates a company and its links. To edit a company, include its internal `id` and send the complete set of links to keep. At least one link is required. Returns `{"id":"COMPANY_UUID"}`.

   ```json
   {"name":"Northside","links":[{"appId":"crm","hostId":"17"},{"appId":"hr","hostId":"804"}]}
   ```

2. **PUT /v1/admin/authority** maps a host authority to a PDF role. Returns `{"ok":true}`. Set `role` to `null` to remove a custom mapping. The seeded developer key `MASTER_ADMIN` is reserved.

   ```json
   {"appId":"crm","authority":"4","role":"company_admin"}
   ```

3. **PUT /v1/admin/user** sets an optional company-specific role override. Use `null` for the role to remove it. Allowed individual roles are `user`, `branch_admin`, `company_admin`, and `group_admin`. Authority mappings also support `master_admin`. Returns `{"ok":true}`.

   ```json
   {"linkId":"LINK_UUID","userId":"42","role":"branch_admin"}
   ```

4. **POST /v1/admin/copies** copies the source's current layout and sample data, records its source revision, and saves the grants. Returns `{"id":"COPY_ID"}`. Keep this ID for the host backend.

   ```json
   {
     "sourceId":"invoice",
     "linkId":"LINK_UUID",
     "name":"Northside CRM invoice",
     "grants":[
       {"kind":"role","subject":"company_admin","branch":"","permission":"edit"},
       {"kind":"user","subject":"42","branch":"east","permission":"view"}
     ]
   }
   ```

5. **PUT /v1/admin/grants** replaces the entire grant list on an existing company copy. An empty list removes ordinary editor access. Backend rendering still follows copy ownership. Returns `{"ok":true}`.

   ```json
   {"templateId":"COPY_ID","grants":[{"kind":"role","subject":"company_admin","permission":"edit"}]}
   ```

## Errors

Errors generally include an `error` string. Requests have a 5 MiB body limit, including embedded images and sample JSON.

| HTTP status | What to check |
| --- | --- |
| 400 | Invalid request body, document format, ID, or grant. Check required fields and types. |
| 401 | Missing/invalid service key or CRM credential, expired editor session, or invalid launch code. |
| 403 | Unregistered company, view-only user attempting to save, or missing admin authority. |
| 404 | Unknown or inaccessible template, or a copy owned by a different app/company. |
| 409 | Stale revision, duplicate registration/grant/copy, or a link still in use. |
| 413 | Payload exceeds the API or proxy size limit. |
| 502 | PDF converter unavailable or unable to process the document, or a CRM validator failure. |
