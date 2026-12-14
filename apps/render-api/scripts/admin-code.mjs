import { randomBytes, createHash } from 'node:crypto';
import { Client } from 'pg';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL');
const client = new Client({connectionString:process.env.DATABASE_URL});
await client.connect();
try {
  const code = 'admin_' + randomBytes(32).toString('base64url');
  await client.query('DELETE FROM admin_launch_codes WHERE expires_at <= now()');
  await client.query("INSERT INTO admin_launch_codes VALUES($1,now()+interval '60 seconds')",
    [createHash('sha256').update(code).digest('hex')]);
  console.log('Open the standalone editor and enter this single-use code within 60 seconds:\n' + code);
} finally { await client.end(); }
