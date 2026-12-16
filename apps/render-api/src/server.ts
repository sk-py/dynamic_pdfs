import { definition, registerEditor } from './editorApi';
import { TemplateService, fail } from './templateService';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Pool } from 'pg';
import { PgStore } from './postgres';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import type { TemplateDef } from '@pdf-templates/schema';
import { TemplateError } from './errors';
import { GotenbergError } from './gotenberg';
import { renderTemplateToPdf } from './render';

const TEMPLATES_DIR = new URL('../templates/', import.meta.url);

const nodeSchema = z.record(z.string(), z.unknown());
const templateSchema = z.object({
  body: nodeSchema,
  header: nodeSchema.optional(),
  footer: nodeSchema.optional(),
  page: definition.shape.page,
});

const requestSchema = z
  .object({
    templateId: z.string().regex(/^[a-z0-9_-]{1,64}$/).optional(),
    template: templateSchema.optional(),
    data: z.record(z.string(), z.unknown()).default({}),
  })
  .refine((b) => b.templateId || b.template, { message: 'Provide templateId or template' });

type Renderer = (t: TemplateDef, data: Record<string, any>) => Promise<Uint8Array>;

export function buildServer(deps: { store?: TemplateService | PgStore; render?: Renderer; loadTemplate?: (id: string) => Promise<TemplateDef> } = {}) {
  const render = deps.render ?? ((t, d) => renderTemplateToPdf(t, d));
  const loadTemplate =
    deps.loadTemplate ??
    (async (id: string) => JSON.parse(await readFile(new URL(`${id}.template.json`, TEMPLATES_DIR), 'utf8')) as TemplateDef);

  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', bodyLimit: 5 * 1024 * 1024 });
  const localOrigins = process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://localhost:5174';


  const pool = !deps.store && process.env.DATABASE_URL ? new Pool({connectionString:process.env.DATABASE_URL}) : undefined;
  if (pool) app.addHook('onClose', async()=>pool.end());
  const store = deps.store ?? (pool ? new PgStore(pool) : new TemplateService());
  const corsOrigins = (process.env.CORS_ORIGINS ?? localOrigins).split(',').map(origin=>origin.trim()).filter(Boolean);
  app.register(cors, {
    origin: async (origin:string|undefined) => {
      if (!origin) return false;
      if (corsOrigins.includes(origin)) return true;
      return store instanceof PgStore && (await store.frameOrigins()).includes(origin);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-API-Key'],
  });
  const preview = deps.render ?? ((t: TemplateDef, data: Record<string, unknown>) =>
    renderTemplateToPdf(t, data, { preview: true }));
  const editor = registerEditor(app, store, preview);
  app.setErrorHandler((err, req, reply) => {
    const e = err as Error & { statusCode?: number };
    const code = (err as {code?:string}).code;
    if (e instanceof z.ZodError) return reply.code(400).send({error:e.issues[0].message});
    if (code === '23505') return reply.code(409).send({error:'That registration, grant or copy already exists'});
    if (code === '23503') return reply.code(409).send({error:'The selected record is missing or still in use'});
    const status = e instanceof GotenbergError ? 502 : e instanceof TemplateError ? 400 : e.statusCode ?? 500;
    if (status >= 500) req.log.error(e);
    reply.code(status).send({ error: status === 500 ? 'Internal server error' : e.message });
  });

  app.addHook('onRequest', async (req, reply) => {
    const key = process.env.API_KEY;
    if (key && !editor.configured && req.routeOptions.url === '/render' && req.headers['x-api-key'] !== key) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  app.get('/health', async () => ({ ok: true }));

  // Used by your app (templateId + data) and by the editor's Preview button (inline template + data).
  app.post('/render', async (req, reply) => {
    if (store instanceof PgStore || editor.configured || process.env.NODE_ENV === 'production') {
      const appId = await editor.service(req);
      const input = z.object({ templateId: z.string().min(1), companyId: z.string().min(1), data: z.record(z.unknown()) }).strict().safeParse(req.body);
      if (!input.success) fail(400, 'Expected templateId, companyId and data');
      const { templateId, companyId, data } = input.data;
      const def = await store.forRender(templateId, appId, companyId);
      return reply.type('application/pdf').send(Buffer.from(await render(def, data)));
    }
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid request', details: parsed.error.issues });
    const { templateId, template, data } = parsed.data;

    try {
      const def = template ? (template as unknown as TemplateDef) : await loadTemplate(templateId!);
      const pdf = await render(def, data);
      return reply.header('content-type', 'application/pdf').send(Buffer.from(pdf));
    } catch (e) {
      if (e instanceof TemplateError) return reply.code(400).send({ error: e.message });
      if (e instanceof GotenbergError) {
        req.log.error(e);
        return reply.code(502).send({ error: 'PDF renderer unavailable or rejected the document', detail: e.message });
      }
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return reply.code(404).send({ error: 'Template not found' });
      throw e;
    }
  });

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 4000);
  buildServer().listen({ port, host: process.env.HOST ?? '127.0.0.1' }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
