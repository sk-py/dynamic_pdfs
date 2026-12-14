import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PgStore } from './postgres';
import { fail } from './templateService';

const username = z.string().trim().min(1).max(100).toLowerCase().regex(/^[a-z0-9._@-]+$/, 'Invalid username');
const credentials = z.object({username, password:z.string().min(1).max(256)});
const newAccount = credentials.extend({password:z.string().min(12,'Use at least 12 characters').max(256)});

function derive(password:string, salt:string):Promise<Buffer> {
  return new Promise((resolve,reject) => scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},
    (error,key)=>error ? reject(error) : resolve(key)));
}

export function registerPasswordLogin(app:FastifyInstance, db:PgStore, signIn:(name:string)=>unknown) {
  // Keep expensive password checks bounded, including attempts for unknown usernames.
  const attempts = new Map<string,number>();
  let resetAt = 0;
  let checking = 0;
  app.post('/v1/editor/login', async (req,reply) => {
    const input = credentials.parse(req.body);
    if (Date.now() >= resetAt) {
      attempts.clear();
      resetAt = Date.now() + 60_000;
    }
    const count = attempts.get(input.username) ?? 0;
    if (count >= 8 || checking >= 4 || (!count && attempts.size >= 1000)) {
      reply.header('Retry-After','60');
      fail(429,'Too many login attempts. Try again in a minute.');
    }
    attempts.set(input.username,count+1);
    checking++;
    try {
      let valid:boolean;
      if (input.username === 'admin') {
        const configured = process.env.MASTER_ADMIN_PASSWORD;
        const hash = (value:string) => createHash('sha256').update(value).digest();
        valid = !!configured && timingSafeEqual(hash(input.password),hash(configured));
      } else {
        const result = await db.pool.query('SELECT salt,password_hash FROM master_admin_accounts WHERE username=$1',[input.username]);
        const row = result.rows[0];
        const actual = await derive(input.password,row?.salt ?? 'unknown-account');
        valid = !!row && timingSafeEqual(actual,Buffer.from(row.password_hash,'hex'));
      }
      if (!valid) fail(401,'Incorrect username or password');
      attempts.delete(input.username);
      reply.header('Cache-Control','no-store');
      return signIn(input.username);
    } finally { checking--; }
  });
}

// Mounted inside the password-authenticated master-admin route group.
export function registerAccountManagement(api:FastifyInstance,db:PgStore) {
  api.get('/',async () => {
    const result = await db.pool.query('SELECT username FROM master_admin_accounts ORDER BY username');
    return result.rows;
  });
  api.post('/',async (req,reply) => {
    const input = newAccount.parse(req.body);
    if (input.username==='admin') fail(409,'The initial admin account is configured on the server');
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(input.password,salt);
    const result = await db.pool.query('INSERT INTO master_admin_accounts VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [input.username,salt,hash.toString('hex')]);
    if (!result.rowCount) fail(409,'Username already exists');
    return reply.code(201).send({username:input.username});
  });
}
