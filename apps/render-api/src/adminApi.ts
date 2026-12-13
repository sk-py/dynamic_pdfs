import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { PgStore, roles } from './postgres';
import { registerIntegrations } from './integrations';
import { registerAccountManagement } from './masterAdmins';
import { fail, type Principal } from './templateService';

const field=z.string().trim().min(1).max(200);
const uuid=z.string().uuid();
const grant=z.object({kind:z.enum(['role','user']),subject:field,branch:z.string().max(200).default(''),permission:z.enum(['view','edit'])})
  .refine(g=>g.kind==='user' || roles.some(r=>r===g.subject),'Unknown grant role');
const grants=z.array(grant).max(1000);
const company=z.object({id:uuid.optional(),name:field,links:z.array(z.object({appId:field,hostId:field})).min(1)
  .refine(links=>new Set(links.map(l=>l.appId)).size===links.length,'Each application can be selected once')});

export function registerAdmin(app:FastifyInstance, db:PgStore, principal:(req:FastifyRequest)=>Promise<Principal>) {
  app.register(async api=>{
    api.addHook('onRequest',async req=>{if ((await principal(req)).role!=='master_admin') fail(403,'Master admin required');});
    api.get('/',async()=>db.adminData());
    registerIntegrations(api,db);
    api.register(async accounts=>{
      accounts.addHook('onRequest',async req=>{
        if (!(await principal(req)).localAdmin) fail(403,'Sign in with a PDF master-admin account');
      });
      registerAccountManagement(accounts,db);
    },{prefix:'/accounts'});
    api.post('/companies',async req=>{
      const d=company.parse(req.body);
      return db.company(d.name,d.links,d.id);
    });
    api.put('/authority',async req=>{
      const d=z.object({appId:field,authority:field,role:z.enum(['master_admin',...roles]).nullable()}).parse(req.body);
      if (d.role) {
        const r=await db.pool.query(`INSERT INTO authority_roles VALUES($1,$2,$3) ON CONFLICT(app_id,authority)
          DO UPDATE SET role=EXCLUDED.role WHERE authority_roles.authority <> 'MASTER_ADMIN'`,[d.appId,d.authority,d.role]);
        if (!r.rowCount) fail(403,'Developer authority is managed during deployment');
      } else await db.pool.query("DELETE FROM authority_roles WHERE app_id=$1 AND authority=$2 AND authority <> 'MASTER_ADMIN'",[d.appId,d.authority]);
      return {ok:true};
    });
    api.put('/user',async req=>{
      const d=z.object({linkId:uuid,userId:field,role:z.enum(roles).nullable()}).parse(req.body);
      if (d.role) await db.pool.query('INSERT INTO user_roles VALUES($1,$2,$3) ON CONFLICT(link_id,user_id) DO UPDATE SET role=EXCLUDED.role',[d.linkId,d.userId,d.role]);
      else await db.pool.query('DELETE FROM user_roles WHERE link_id=$1 AND user_id=$2',[d.linkId,d.userId]);
      return {ok:true};
    });
    api.post('/copies',async req=>{
      const d=z.object({sourceId:field,linkId:uuid,name:field,grants}).parse(req.body);
      return db.copy(d.sourceId,d.linkId,d.name,d.grants);
    });
    api.put('/grants',async req=>{
      const d=z.object({templateId:field,grants}).parse(req.body);
      return db.transaction(async c=>{
        if (!(await c.query('SELECT id FROM templates WHERE id=$1 AND link_id IS NOT NULL FOR UPDATE',[d.templateId])).rowCount) fail(404,'Company copy not found');
        await db.grants(c,d.templateId,d.grants);
        return {ok:true};
      });
    });
  },{prefix:'/v1/admin'});
}
