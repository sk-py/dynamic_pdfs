import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { PgStore } from './postgres';
import { fail } from './templateService';

export const applicationOrigin = z.string().trim().max(255).refine(value => {
  try {
    const url = new URL(value);
    if (url.origin !== value) return false;
    if (url.protocol === 'http:') return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return /^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(value);
  } catch { return false; }
}, 'Enter an exact HTTPS origin or a local testing origin such as http://localhost:5173, without a path or trailing slash');

const origins = z.array(applicationOrigin).max(30).transform(values => [...new Set(values)]);
const appId = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/, 'Use lowercase letters, digits and hyphens');
export const digest = (value:string) => createHash('sha256').update(value).digest('hex');

export function legacyOrigins(): string[] {
  return (process.env.HOST_ORIGINS || '').split(',').filter(Boolean).map(value => applicationOrigin.parse(value));
}

export function registerIntegrations(api:FastifyInstance, db:PgStore) {
  api.post('/applications', async req => {
    const d = z.object({id:appId, origins}).parse(req.body);
    await db.transaction(async c => {
      await c.query('INSERT INTO applications(id,origins) VALUES($1,$2)', [d.id,d.origins]);
      await c.query("INSERT INTO authority_roles VALUES($1,'MASTER_ADMIN','master_admin')",[d.id]);
    });
    return {id:d.id};
  });
  api.put<{Params:{id:string}}>('/applications/:id/origins', async req => {
    const d = z.object({origins}).parse(req.body);
    const r = await db.pool.query('UPDATE applications SET origins=$2 WHERE id=$1',[req.params.id,d.origins]);
    if (!r.rowCount) fail(404,'Unknown application');
    return {ok:true};
  });
  api.post<{Params:{id:string}}>('/applications/:id/key', async (req,reply) => {
    const {revoke} = z.object({revoke:z.boolean()}).parse(req.body);
    const key = revoke ? null : randomBytes(32).toString('base64url');
    const r = await db.pool.query('UPDATE applications SET key_managed=true,key_hash=$2 WHERE id=$1',
      [req.params.id,key && digest(key)]);
    if (!r.rowCount) fail(404,'Unknown application');
    reply.header('Cache-Control','no-store');
    return key ? {key} : {ok:true};
  });
}
