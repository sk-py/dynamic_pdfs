import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { Pool } from 'pg';
import { expect, it, vi } from 'vitest';
import { buildServer } from '../src/server';
import { renderTemplateToPdf } from '../src/render';
import type { TemplateDef } from '@pdf-templates/schema';
import { PgStore } from '../src/postgres';

it.runIf(process.env.PDF_TEST_DATABASE_URL)('isolates company copies and applies authority, user and branch grants on each request', async () => {
  const schema = 'test_' + randomUUID().replaceAll('-','');
  const pool = new Pool({connectionString:process.env.PDF_TEST_DATABASE_URL,options:'-c search_path='+schema});
  const db = new PgStore(pool);
  vi.stubEnv('CRM_SERVICE_KEY','test_crm');
  vi.stubEnv('ECOM_SERVICE_KEY','test_ecom');
  const render = vi.fn(async (template:TemplateDef,data:Record<string,unknown>)=>
    process.env.LIVE_PDF_TEST === '1' ? renderTemplateToPdf(template,data) : new Uint8Array([37,80,68,70]));
  const app = buildServer({store:db,render});
  const send = async (method:'GET'|'POST'|'PUT'|'DELETE',url:string,token:string,payload?:object) =>
    app.inject({method,url,headers:{authorization:'Bearer '+token},payload});
  async function login(authorityId:string,userId?:string,branchId?:string,companyId='17') {
    const l = await send('POST','/v1/editor/launches','test_crm',{companyId,authorityId,userId,branchId});
    expect(l.statusCode,l.body).toBe(200);
    const session = await send('POST','/v1/editor/session','',{launchCode:l.json().launchCode});
    expect(session.statusCode,session.body).toBe(200);
    return session.json().token as string;
  }
  try {
    await pool.query('CREATE SCHEMA '+schema);
    const migration = createRequire(import.meta.url)('../migrations/1797033600000_company-workspace.cjs');
    await migration.up({sql:(sql:string)=>pool.query(sql)});
    const integrations = createRequire(import.meta.url)('../migrations/1797120000000_application-integrations.cjs');
    await integrations.up({sql:(sql:string)=>pool.query(sql)});
    await createRequire(import.meta.url)('../migrations/1797465600000_editor-launch-codes.cjs').up({sql:(sql:string)=>pool.query(sql)});
    const admin = await login('MASTER_ADMIN');
    const accountsMigration = createRequire(import.meta.url)('../migrations/1797292800000_master_admin_accounts.cjs');
    await accountsMigration.up({sql:(sql:string)=>pool.query(sql)});
    const passwordLogin = (username:string,password:string) => send('POST','/v1/editor/login','',{username,password});
    vi.stubEnv('MASTER_ADMIN_PASSWORD','');
    expect((await passwordLogin('admin','unset')).statusCode).toBe(401);
    vi.stubEnv('MASTER_ADMIN_PASSWORD','test-initial-password');
    const initial = await passwordLogin('Admin','test-initial-password');
    expect(initial.statusCode).toBe(200);
    const owner = initial.json().token;
    const accounts = '/v1/admin/accounts/';
    expect((await send('GET',accounts,admin)).statusCode).toBe(403);
    const account = {username:'Developer2',password:'another-test-password'};
    expect((await send('POST',accounts,owner,account)).statusCode).toBe(201);
    expect((await send('POST',accounts,owner,account)).statusCode).toBe(409);
    expect((await send('GET',accounts,owner)).json()).toEqual([{username:'developer2'}]);
    expect((await passwordLogin('developer2','wrong')).statusCode).toBe(401);
    const additional = await passwordLogin('developer2',account.password);
    expect(additional.json()).toMatchObject({role:'master_admin',localAdmin:true});
    expect((await send('GET','/v1/admin/',additional.json().token)).statusCode).toBe(200);
    expect((await send('POST','/v1/editor/logout',additional.json().token)).statusCode).toBe(204);
    // Stateless sign-out discards the browser credentials. Issued JWTs live to expiry.
    expect((await send('GET',accounts,additional.json().token)).statusCode).toBe(200);
    expect((await send('GET','/v1/admin/',admin)).statusCode).toBe(200);
    const post = async (path:string,payload:object) => {
      const res=await send('POST',path,admin,payload);expect(res.statusCode,res.body).toBe(200);return res.json();
    };
    const company = await post('/v1/admin/companies',{name:'Client A',links:[{appId:'crm',hostId:'17'}]});
    await post('/v1/admin/companies',{id:company.id,name:'Client A',links:[{appId:'crm',hostId:'17'},{appId:'ecom',hostId:'99'}]});
    await post('/v1/admin/companies',{name:'Client B',links:[{appId:'crm',hostId:'18'}]});
    const {links}=(await send('GET','/v1/admin/',admin)).json();
    const linkId=links.find((l:{appId:string;hostId:string})=>l.appId==='crm' && l.hostId==='17').id;
    const draft={name:'Invoice',template:{body:{type:'doc',content:[{type:'paragraph'}]}},sample:{}};
    const source=await post('/v1/templates',draft);
    const grant={kind:'role',subject:'branch_admin',branch:'east',permission:'view'};
    const copy=await post('/v1/admin/copies',{sourceId:source.id,linkId,name:'Invoice A',grants:[grant]});
    const ecomLink=links.find((l:{appId:string})=>l.appId==='ecom').id;
    const other=await post('/v1/admin/copies',{sourceId:source.id,linkId:ecomLink,name:'Ecommerce invoice',grants:[]});
    expect(copy.id).not.toBe(source.id);
    expect(copy.id).not.toBe(other.id);
    const grants='/v1/admin/grants';
    expect((await send('PUT','/v1/admin/authority',admin,{appId:'crm',authority:'4',role:'branch_admin'})).statusCode).toBe(200);
    const viewer=await login('4','42','east');
    const newApp='/v1/admin/applications';
    expect((await send('POST',newApp,viewer,{id:'sales',origins:[]})).statusCode).toBe(403);
    await post(newApp,{id:'sales',origins:['https://sales.example.com']});
    const policy=await send('GET','/v1/editor/frame-policy','');
    expect(policy.headers['x-frame-origins']).toContain('https://sales.example.com');
    const issued=await post(newApp+'/sales/key',{revoke:false});
    const launchIdentity={companyId:'1',authorityId:'MASTER_ADMIN'};
    expect((await send('POST','/v1/editor/launches',issued.key,launchIdentity)).statusCode).toBe(200);
    await post(newApp+'/sales/key',{revoke:true});
    expect((await send('POST','/v1/editor/launches',issued.key,launchIdentity)).statusCode).toBe(401);
    const path='/v1/templates/'+copy.id;
    expect((await send('GET',path,viewer)).json().canEdit).toBe(false);
    expect((await send('PUT',path,viewer,{...draft,revision:1})).statusCode).toBe(403);
    expect((await send('GET','/v1/admin/',viewer)).statusCode).toBe(403);
    expect((await send('GET',path,await login('4','42','west'))).statusCode).toBe(404);
    expect((await send('GET',path,await login('4','42','east','18'))).statusCode).toBe(404);
    expect((await send('PUT','/v1/admin/user',admin,{linkId,userId:'42',role:'company_admin'})).statusCode).toBe(200);
    expect((await send('GET',path,viewer)).statusCode).toBe(404);
    expect((await send('PUT',grants,admin,{templateId:copy.id,grants:[{...grant,kind:'user',subject:'42',permission:'edit'}]})).statusCode).toBe(200);
    expect((await send('PUT',path,viewer,{...draft,name:'Edited',sample:{logo:'crm.png'},revision:1})).statusCode).toBe(200);
    expect((await send('GET','/v1/templates/'+source.id,admin)).json().name).toBe('Invoice');
    expect((await send('GET','/v1/templates/'+other.id,admin)).json().sample).toEqual({});
    const payload={companyId:'17',templateId:copy.id,data:{}};
    expect((await send('POST','/render','test_crm',payload)).statusCode).toBe(200);
    expect((await send('POST','/render','test_ecom',payload)).statusCode).toBe(404);
    expect((await send('POST','/render','test_crm',{...payload,companyId:'18'})).statusCode).toBe(404);
    expect((await send('POST','/v1/editor/launches','test_crm',{companyId:'absent',authorityId:'4'})).statusCode).toBe(403);
    const cascade = createRequire(import.meta.url)('../migrations/1797206400000_cascade-template-copies.cjs');
    await cascade.up({sql:(sql:string)=>pool.query(sql)});
    const remove = (id:string, token=admin) => send('DELETE','/v1/templates/'+id,token);
    expect((await remove(copy.id,viewer)).statusCode).toBe(403);
    const extra = await post('/v1/admin/copies',{sourceId:source.id,linkId,name:'Disposable copy',grants:[grant]});
    expect((await remove(extra.id)).statusCode).toBe(204);
    expect((await send('GET',path,admin)).statusCode).toBe(200);
    const unrelated = await post('/v1/templates',{...draft,name:'Separate source'});
    expect((await remove(source.id)).statusCode).toBe(204);
    for (const id of [source.id,copy.id,other.id,extra.id]) {
      expect((await send('GET','/v1/templates/'+id,admin)).statusCode).toBe(404);
    }
    expect((await pool.query('SELECT template_id FROM template_grants')).rows).toEqual([]);
    expect((await send('POST','/render','test_crm',payload)).statusCode).toBe(404);
    expect((await remove(source.id)).statusCode).toBe(404);
    expect((await send('GET','/v1/templates/'+unrelated.id,admin)).statusCode).toBe(200);
  } finally {
    await app.close();
    await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');
    await pool.end();
    vi.unstubAllEnvs();
  }
},30000);
