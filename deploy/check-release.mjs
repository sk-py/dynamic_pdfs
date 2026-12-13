import assert from 'node:assert/strict';

const base = 'http://127.0.0.1:' + (process.env.WEB_PORT || '8080');
const page = await fetch(base + '/embed');
assert.equal(page.status, 200);
const origins = process.env.HOST_ORIGINS;
const headerOrigins = page.headers.get('content-security-policy').split(' ').slice(1);
const html = await page.text();
assert.ok(html.includes(`name="pdf-host-origins" content="${headerOrigins.join(',')}"`));
for (const origin of origins.split(',')) assert.ok(headerOrigins.includes(origin));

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
const newOrigin = 'https://accounts.example.org';
const id = 'release-' + Date.now();
await post('/v1/admin/applications', {id,origins:[newOrigin]}, session.token);
const registeredPage = await fetch(base + '/embed');
assert.ok(registeredPage.headers.get('content-security-policy').split(' ').includes(newOrigin));
assert.ok((await registeredPage.text()).includes(newOrigin));
const issued = await (await post('/v1/admin/applications/'+id+'/key',{revoke:false},session.token)).json();
await post('/v1/editor/launches',{companyId:'ci',authorityId:'MASTER_ADMIN'},issued.key);
await post('/v1/admin/applications/'+id+'/key',{revoke:true},session.token);
const revoked = await fetch(base + '/api/v1/editor/launches', {
  method:'POST', headers:{Authorization:'Bearer '+issued.key,'Content-Type':'application/json'},
  body:JSON.stringify({companyId:'ci',authorityId:'MASTER_ADMIN'})
});
assert.equal(revoked.status,401);
const source = await fetch(base + '/api/v1/templates/invoice', {
  headers: { Authorization: 'Bearer ' + session.token }
});
assert.equal(source.status, 200);
const { template, sample } = await source.json();
const pdf = await post('/v1/editor/preview', { template, data: sample }, session.token);
assert.equal(pdf.headers.get('content-type'), 'application/pdf');
assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
