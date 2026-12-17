# Connect a host application

A host has two jobs. Its frontend opens the PDF workspace for a signed-in user. Its backend generates a PDF for a business record, such as a service report.

## 1. Gather the integration details

| Detail | Example | Used for |
| --- | --- | --- |
| Host application and private service key | `crm` and its `CRM_SERVICE_KEY` | Identifying the calling backend |
| Browser origin | `https://crm.example.com` | Permitting the iframe and its messages |
| Editor URL | `https://pdf.example.com/embed` | Loading the workspace |
| PDF API base URL | `http://pdf-api:4000` on the private network | Requesting launches and PDFs |
| Verified host company and authority | Company `17`, authority `4` | Looking up the company and PDF role |
| Verified user or branch ID | User `42`, branch `east` | Matching individual or branch grants |
| Company copy ID and data mapping | Copy UUID and fields such as `jobNo` | Rendering the right record and layout |

In **Administration ? Applications**, select or register the application, save its exact frontend origins, such as https://crm.example.com or http://localhost:5174 for local testing, and generate its backend service key. Store the key on the host backend. Then register the company, map authorities and assign a template copy. A company-wide role grant works with company and authority alone.

## 2. Implement the launch endpoint on the host backend

Expose a route such as `POST /api/pdf-editor/launch` behind the host's existing login middleware. A logged-in user clicks **PDF templates** and the frontend calls this route with its usual host credential.

The host backend reads the verified company, authority, user and branch from the session. It calls `POST /v1/editor/launches` with its **service** Bearer key and those values. Return the PDF service's successful JSON to the browser and set `Cache-Control: no-store`. Keep the service key on the server. [Request and response](api.md)

## 3. Mount the iframe and pass the launch code

Register the listener before setting the iframe URL so the ready message cannot arrive too early. This example assumes the host already fetched a successful launch response. In React, call the cleanup function when the page unmounts or the user retries.

```js
function openEditor(frame, { editorUrl, launchCode }) {
  const editorOrigin = new URL(editorUrl).origin;

  function onReady(event) {
    if (event.source !== frame.contentWindow || event.origin !== editorOrigin) return;
    if (event.data?.type !== "pdf-editor.ready") return;
    window.removeEventListener("message", onReady);
    frame.contentWindow.postMessage(
      { type: "pdf-editor.launch", launchCode },
      editorOrigin
    );
  }

  window.addEventListener("message", onReady);
  frame.src = editorUrl;
  return () => window.removeEventListener("message", onReady);
}
```

The iframe exchanges the one-time code for a one-hour access JWT and a seven-day refresh JWT. The editor renews access automatically when a request encounters an expired access token. A fresh iframe launch uses the host's current identity. After seven days the user needs a fresh launch or standalone sign-in.

## 4. Render a business record

Add a download action to the host. Its backend checks that the user can read the requested record, determines the record's company, selects the assigned copy ID, and maps the record into template fields. Call `POST /render` and stream the returned bytes to the user with `Content-Type: application/pdf`. For a downloadable filename, the host may add `Content-Disposition: attachment; filename="service-report.pdf"`. The PDF backend authorizes the application and owner company. User-level record permissions remain the host's responsibility.

## 5. Try the existing CRM development integration

The React CRM uses its protected `/pdf-templates` page and existing Axios login header. During development its proxy forwards the launch request to the temporary Node adapter at Fastify's `POST /api/pdf-editor/launch`. This adapter posts the Bearer token to CRM's configured `validateToken` endpoint and reads the verified identity.

1. In the PDF API environment, set `CRM_VALIDATE_TOKEN_URL` to the correct CRM environment's HTTPS validator and configure `DATABASE_URL`. If testing backend render calls, set a known `CRM_SERVICE_KEY` and use `npm run dev:api`.
2. Run the PDF editor on port 5173. Its default development parent origins include localhost and 127.0.0.1 on port 5174.
3. In the CRM checkout, run `npm run dev -- --port 5174 --strictPort`. Log in and open `/pdf-templates`. Use a registered company with a matching grant for an ordinary-user test.
4. When Spring Boot implements the host launch endpoint with the same contract, set the CRM build variable `VITE_PDF_HOST_BASE_URL` to that backend's base URL. The iframe exchange stays the same.

For a local Vite server use `VITE_HOST_ORIGINS`. For the production Compose deployment manage origins in **Administration ? Applications**. [Production setup](production.md)
