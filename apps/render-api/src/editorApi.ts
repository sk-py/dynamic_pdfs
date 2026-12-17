import { PgStore } from './postgres';
import { registerAdmin } from './adminApi';
import { registerPasswordLogin } from './masterAdmins';
import { digest } from './integrations';
import { randomBytes } from 'node:crypto';
import { editorJwt } from './editorJwt';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getSchema } from '@tiptap/core';
import { createExtensions, type TemplateDef } from '@pdf-templates/schema';
import { fail, TemplateService, type Principal, type Assignment } from './templateService';

const field = z.string().trim().min(1).max(200);
const assignment = z.object({ appId: field, companyId: field, userId: field });
const hostId = z.union([field,z.number().int()]).transform(String);
const identity = z.object({companyId:hostId, userId:hostId.optional(), authorityId:hostId.optional(), role:field.optional(), branchId:hostId.optional()}).refine(v=>v.authorityId || v.role,'Host authority required');
const schema = getSchema(createExtensions());
const doc = z.object({ type: z.literal('doc') }).passthrough().refine(value => {
  try { schema.nodeFromJSON(value).check(); return true; } catch { return false; }
}, 'Invalid document');
const margin = z.number().min(0).max(100);
export const definition = z.object({
  body: doc, header: doc.optional(), footer: doc.optional(),
  page: z.object({ size: z.enum(['A4','Letter']).optional(), orientation: z.enum(['portrait','landscape']).optional(),
    headerGapMm:z.number().min(0).max(50).optional(),
    pageFrame:z.object({marginMm:z.number().min(0).max(20),paddingMm:z.number().min(0).max(20),widthPt:z.number().min(0.5).max(4)}).optional(),
    bodyBorder: z.boolean().optional(), repeatHeader: z.boolean().optional(), repeatFooter: z.boolean().optional(),
    numbering: z.enum(['off','number','page','pageNo','total']).optional(),
    numberPosition: z.enum(['header','footer']).optional(), numberAlign: z.enum(['left','center','right']).optional(),
    watermarkStyle: z.object({
      opacity: z.number().min(0).max(100).optional(), tilt: z.number().min(-90).max(90).optional(),
      size: z.number().min(8).max(200).optional(), color: z.string().regex(/^#[0-9a-f]{6}$/i).optional()
    }).optional(),
    watermark: z.string().max(80).optional(),
    marginsMm: z.object({ top: margin, right: margin, bottom: margin, left: margin }).optional() }).optional()
});
const draft = z.object({ name: field, template: definition, sample: z.record(z.unknown()),
  revision: z.number().int().positive().optional(), assignments: z.array(assignment).optional() });
const parse = <T>(validator: z.ZodType<T>, input: unknown): T => {
  const result = validator.safeParse(input);
  return result.success ? result.data : fail(400, result.error.issues[0].message);
};
export function registerEditor(app: FastifyInstance, store: TemplateService | PgStore,
  render: (t: TemplateDef, data: Record<string, unknown>) => Promise<Uint8Array>) {
  const hosts = new Map<string,string>();
  for (const id of ['crm','hr','ecom']) {
    const key = process.env[id.toUpperCase() + '_SERVICE_KEY'];
    if (key && hosts.has(key)) throw new Error('Host credentials must be distinct');
    if (key) hosts.set(key, id);
  }
  const jwt=editorJwt();
  const codes = new Map<string,{ p: Principal; expires: number }>();
  const issueCode = async (p: Principal) => {
    const key = randomBytes(32).toString('base64url');
    if(store instanceof PgStore) {
      await store.pool.query("WITH cleanup AS (DELETE FROM editor_launch_codes WHERE expires_at<=now()) INSERT INTO editor_launch_codes VALUES ($1,$2,now()+interval '60 seconds')",[digest(key),p]);
      return key;
    }
    for (const [k,v] of codes) if (v.expires <= Date.now()) codes.delete(k);
    codes.set(key, { p, expires: Date.now() + 60_000 });
    return key;
  };
  const bearer = (req: FastifyRequest) => req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1] ?? '';
  const service = async (req: FastifyRequest):Promise<string> => {
    const key = bearer(req);
    if (!key) fail(401,'Invalid service credential');
    const legacy = hosts.get(key);
    if (!(store instanceof PgStore)) return legacy ?? fail(401,'Invalid service credential');
    const result = await store.pool.query('SELECT id FROM applications WHERE key_hash=$1 OR (id=$2 AND NOT key_managed)',
      [digest(key),legacy ?? null]);
    return result.rows[0]?.id ?? fail(401,'Invalid service credential');
  };
  app.get('/v1/editor/frame-policy', async (_req,reply) => {
    const permitted = store instanceof PgStore ? await store.frameOrigins() : [];
    return reply.header('Cache-Control','no-store').header('X-Frame-Origins',permitted.join(','))
      .header('X-Frame-Policy','frame-ancestors '+(permitted.join(' ') || "'none'")).send({});
  });
  const resolve = async (p:Principal) => store instanceof PgStore && !p.localAdmin ? store.resolve(p) : p;
  const principal = async (req: FastifyRequest) => {
    return resolve(await jwt.verify(bearer(req),'access'));
  };
  const sessionFor=async(p:Principal)=>({...await resolve(p),companyWorkspace:store instanceof PgStore,
    token:await jwt.sign(p,'access'),refreshToken:await jwt.sign(p,'refresh')});
  app.post('/v1/editor/refresh',async(req,reply)=>{
    const p=await jwt.verify(bearer(req),'refresh');
    await resolve(p);
    reply.header('Cache-Control','no-store');
    return {token:await jwt.sign(p,'access')};
  });
  const launch = async (p: Principal) => {
    await resolve(p);
    return ({
    editorUrl: process.env.EDITOR_URL || 'http://localhost:5173/embed',
    launchCode: await issueCode(p), expiresInSeconds: 60
  }); };
  app.post('/v1/editor/launches', async (req, reply) => {
    const appId = await service(req);
    reply.header('Cache-Control','no-store');
    const d = identity.parse(req.body);
    const role = d.role === 'master_admin' ? 'master_admin' : 'user';
    if (!(store instanceof PgStore) && !d.userId) fail(400,'User ID required in legacy mode');
    return launch({appId, companyId:d.companyId,userId:d.userId ?? '',branchId:d.branchId,
      role, authority:d.authorityId ?? (role === 'master_admin' ? 'MASTER_ADMIN' : d.role)});
  });
  const validator = process.env.CRM_VALIDATE_TOKEN_URL ?? "https://service-test.actifyzone.com/CRM-SERVICE//api/auth/validateToken";
  const adapterAppId = process.env.CRM_ADAPTER_APP_ID?.trim() || 'crm';
  if (validator && new URL(validator).protocol !== 'https:') throw new Error('CRM_VALIDATE_TOKEN_URL must use HTTPS');
  app.post('/api/pdf-editor/launch', async (req, reply) => {
    if (!bearer(req)) fail(401,'CRM login required');
    if (!validator) fail(503,'Configure CRM_VALIDATE_TOKEN_URL and restart the PDF API');
    const response = await fetch(validator, {
      method: 'POST', headers: { Authorization: req.headers.authorization! },
      redirect: 'error', signal: AbortSignal.timeout(10000)
    }).catch(() => fail(502,'CRM identity service unavailable'));
    if (response.status === 401 || response.status === 403) fail(response.status,'CRM authorization failed');
    if (!response.ok) fail(502,'CRM identity service unavailable');
    const profile = await response.json();
    const id = z.union([field, z.number().int()]).transform(String);
    const result = z.object({ id:id.optional(), authority: field, authority_id:id.nullish(), branchId:id.nullish(), companyId: id.nullish(), groupCompanyId: id.nullish() }).safeParse(profile);
    if (!result.success) fail(502,'Invalid CRM identity response');
    const user = result.data;
    const role = user.authority === 'MASTER_ADMIN' ? 'master_admin' : 'user';
    if (!(store instanceof PgStore) && !user.id) fail(403,'CRM user ID required');
    const companyId = user.companyId ?? (store instanceof PgStore ? undefined : user.groupCompanyId) ?? (role === 'master_admin' ? 'master-admin' : undefined);
    if (!companyId) fail(403,'CRM company required');
    reply.header('Cache-Control','no-store');
    return launch({appId:adapterAppId, userId:user.id ?? '', role, companyId, branchId:user.branchId ?? undefined, authority:role === 'master_admin' ? user.authority : user.authority_id ?? user.authority});
  });
  app.post('/v1/editor/session', async (req, reply) => {
    const { launchCode } = parse(z.object({ launchCode: field }), req.body);
    if (launchCode.startsWith('admin_') && store instanceof PgStore && launchCode.length === 49) {
      const consumed = await store.pool.query('DELETE FROM admin_launch_codes WHERE digest=$1 AND expires_at>now() RETURNING digest',[digest(launchCode)]);
      if (!consumed.rowCount) fail(401,'Launch code expired or invalid');
      const p = await resolve({appId:'crm',userId:'',companyId:'master-admin',role:'master_admin',authority:'MASTER_ADMIN'});
      reply.header('Cache-Control','no-store');
      return sessionFor(p);
    }
    if(store instanceof PgStore) {
      const result=await store.pool.query('DELETE FROM editor_launch_codes WHERE digest=$1 AND expires_at>now() RETURNING principal',[digest(launchCode)]);
      if(!result.rowCount) fail(401,'Launch code expired or invalid');
      reply.header('Cache-Control','no-store');
      return sessionFor(result.rows[0].principal);
    }
    const code = codes.get(launchCode);
    if (!code || code.expires <= Date.now()) fail(401, 'Launch code expired or invalid');
    codes.delete(launchCode);
    reply.header('Cache-Control','no-store');
    return sessionFor(code.p);
  });
  const base = '/v1/templates';
  app.get(base, async req => (await store.list(await principal(req))).map(row => ({
    ...row, payloadPath: base + '/' + encodeURIComponent(row.id) + '/payload'
  })));
  app.get<{Params:{id:string}}>(base + '/:id/payload', async req => {
    const p = await principal(req);
    const entry = await store.get(p, req.params.id);
    const target = entry.assignments.find((a:Assignment) => a.appId === p.appId && a.companyId === p.companyId)
      ?? entry.assignments.find((a:Assignment) => a.appId === p.appId) ?? entry.assignments[0];
    return { templateId: entry.id, companyId: ('ownerCompanyId' in entry && entry.ownerCompanyId) || target?.companyId || p.companyId, data: entry.sample };
  });
  app.get<{Params:{id:string}}>(base + '/:id', async req => {
    const p = await principal(req);
    const entry = await store.get(p, req.params.id);
    return { ...entry, assignments: p.role === 'master_admin' ? entry.assignments : undefined };
  });
  const save = async (req: FastifyRequest, id?: string) => {
    const p = await principal(req);
    const { revision, assignments, ...value } = parse(draft, req.body);
    const saved = await store.save(p, value, id, revision, assignments);
    return { id: saved.id, revision: saved.revision };
  };
  app.post(base, async req => save(req));
  app.put<{Params:{id:string}}>(base + '/:id', async req => save(req, req.params.id));
  app.delete<{Params:{id:string}}>(base + '/:id', async (req,reply) => {
    if ((await principal(req)).role !== 'master_admin') fail(403,'Master admin required to delete templates');
    await store.remove(req.params.id);
    return reply.code(204).send();
  });
  app.post('/v1/editor/preview', async (req, reply) => {
    await principal(req);
    const value = parse(z.object({ template: definition, data: z.record(z.unknown()) }), req.body);
    return reply.type('application/pdf').send(Buffer.from(await render(value.template, value.data)));
  });
  app.post('/v1/editor/logout', async (req,reply) => {
    return reply.code(204).send();
  });
  if (store instanceof PgStore) {
    registerPasswordLogin(app,store,name=>{
      const p:Principal = {appId:'pdf',companyId:'',userId:name,role:'master_admin',localAdmin:true};
      return sessionFor(p);
    });
    registerAdmin(app,store,principal);
  }
  return { service, configured: store instanceof PgStore || hosts.size > 0 };
}
