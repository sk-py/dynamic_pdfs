import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { buildServer } from '../src/server';

// A local host simulator. Only the terminal can issue admin launch codes.
process.env.CRM_SERVICE_KEY = randomBytes(32).toString('hex');
const api = buildServer();
await api.listen({ port: 4000, host: '127.0.0.1' });
async function issueCode() {
  const response = await api.inject({ method: 'POST', url: '/v1/editor/launches',
    headers: { authorization: 'Bearer ' + process.env.CRM_SERVICE_KEY },
    payload: { userId: 'local-admin', companyId: 'demo', role: 'master_admin' } });
  const { editorUrl, launchCode } = response.json();
  console.log('Open', editorUrl, 'and enter this 60-second launch code:', launchCode);
}
await issueCode();
console.log('Press Enter for a fresh launch code.');
createInterface({ input: process.stdin }).on('line', () => void issueCode());
