import assert from 'node:assert/strict';

const base = 'http://127.0.0.1:' + (process.env.WEB_PORT || '8080');
const page = await fetch(base + '/embed');
assert.equal(page.status, 200);
const origins = process.env.HOST_ORIGINS;
assert.equal(page.headers.get('content-security-policy'), 'frame-ancestors ' + origins.split(',').join(' '));
assert.ok((await page.text()).includes(`name="pdf-host-origins" content="${origins}"`));

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(base + '/api' + path, { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal(response.status, 200, path);
  return response;
}

const launch = await (await post('/v1/editor/launches',
  { companyId: 'ci', authorityId: 'MASTER_ADMIN' }, process.env.CRM_SERVICE_KEY)).json();
assert.equal(launch.editorUrl, 'https://documents.actifyzone.com/embed');
const session = await (await post('/v1/editor/session', { launchCode: launch.launchCode })).json();
const source = await fetch(base + '/api/v1/templates/invoice', {
  headers: { Authorization: 'Bearer ' + session.token }
});
assert.equal(source.status, 200);
const { template, sample } = await source.json();
const pdf = await post('/v1/editor/preview', { template, data: sample }, session.token);
assert.equal(pdf.headers.get('content-type'), 'application/pdf');
assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
