import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { buildServer } from '../src/server';
import { TemplateService } from '../src/templateService';
import { renderTemplateToPdf } from '../src/render';
import type { TemplateDef } from '@pdf-templates/schema';
import { renderDocToHtml } from '../src/astCompiler';

it('launches once, scopes access, persists a rich template and renders its saved revision', async () => {
  vi.stubEnv('CRM_SERVICE_KEY','crm-test');
  vi.stubEnv('HR_SERVICE_KEY','hr-test');
  const dir = await mkdtemp(join(tmpdir(),'pdf-store-'));
  const path = join(dir,'db.json');
  const render = vi.fn(async (template:TemplateDef,data:Record<string,unknown>) =>
    process.env.LIVE_PDF_TEST === '1' ? renderTemplateToPdf(template,data) : new Uint8Array([37,80,68,70]));
  const app = buildServer({store:new TemplateService(path), render});
  const headers = (token:string) => ({authorization:'Bearer ' + token});
  async function login(key:string, role:string) {
    const launch = await app.inject({method:'POST',url:'/v1/editor/launches', headers:headers(key),
      payload:{userId:'7', companyId:'17', role}});
    const redeem = () => app.inject({method:'POST',url:'/v1/editor/session',payload:{launchCode:launch.json().launchCode}});
    const session = await redeem();
    expect((await redeem()).statusCode).toBe(401);
    return headers(session.json().token);
  }
  try {
    const admin = await login('crm-test','master_admin');
    const user = await login('crm-test','user');
    const hr = await login('hr-test','user');
    const url = '/v1/templates/service-breakdown';
    expect((await app.inject({url,headers:user})).statusCode).toBe(404);
    const entry = (await app.inject({url,headers:admin})).json();
    const html = renderDocToHtml(entry.template.body,entry.sample);
    expect(html).toContain('src="data:image/jpeg;base64,');
    expect(html).not.toContain('{{photoUrl}}');
    const payload = {...entry, assignments:[{appId:'crm',companyId:'17',userId:'7'}]};
    const save = () => app.inject({method:'PUT',url,headers:admin,payload});
    const first = await save();
    expect(first.statusCode,first.body).toBe(200);
    expect((await save()).statusCode).toBe(409);
    expect((await app.inject({url,headers:user})).statusCode).toBe(200);
    expect((await app.inject({url,headers:hr})).statusCode).toBe(404);
    const list = await app.inject({url:'/v1/templates',headers:user});
    const [row] = list.json();
    expect(row.payloadPath).toBe(url + '/payload');
    expect(row).not.toHaveProperty('sample');
    const example = await app.inject({url:row.payloadPath,headers:user});
    expect(example.json()).toEqual({companyId:'17',templateId:'service-breakdown',data:entry.sample});
    expect((await app.inject({url:row.payloadPath,headers:hr})).statusCode).toBe(404);
    const create = await app.inject({method:'POST', url:'/v1/templates', headers:user,
      payload:{name:'Field visit',template:entry.template,sample:{}}});
    expect(create.statusCode).toBe(200);
    const id = create.json().id;
    expect(await new TemplateService(path).forRender(id,'crm','17')).toEqual(entry.template);
    const print = (companyId:string) => app.inject({method:'POST',url:'/render',headers:headers('crm-test'),
      payload:{templateId:id,companyId,data:{jobNo:'42'}}});
    const pdf = await print('17');
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0,4).toString()).toBe('%PDF');
    expect((await print('18')).statusCode).toBe(404);
    expect(render).toHaveBeenCalledWith(entry.template,{jobNo:'42'});
    const remove = (auth:typeof admin) => app.inject({method:'DELETE',url:'/v1/templates/'+id,headers:auth});
    expect((await remove(user)).statusCode).toBe(403);
    expect((await remove(admin)).statusCode).toBe(204);
    expect((await print('17')).statusCode).toBe(404);
    expect((await remove(admin)).statusCode).toBe(404);
  } finally {
    await app.close();
    vi.unstubAllEnvs();
    await rm(dir,{recursive:true,force:true});
  }
}, 45_000);

it.each([['','crm'],['crm-test','crm-test']])('uses the verified CRM identity with adapter app %j', async (setting, expectedApp) => {
  vi.stubEnv('CRM_ADAPTER_APP_ID',setting);
  vi.stubEnv('CRM_VALIDATE_TOKEN_URL','https://crm.example.test/api/auth/validateToken');
  const validate = vi.fn(async () => Response.json({id:42,authority:'USER',groupCompanyId:17}));
  vi.stubGlobal('fetch', validate);
  const app = buildServer();
  try {
    const route = {method:'POST' as const,url:'/api/pdf-editor/launch'};
    expect((await app.inject(route)).statusCode).toBe(401);
    const launch = await app.inject({...route,headers:{authorization:'Bearer test-token'},payload:{role:'master_admin',appId:'other'}});
    expect(launch.statusCode).toBe(200);
    const session = await app.inject({method:'POST',url:'/v1/editor/session',payload:{launchCode:launch.json().launchCode}});
    expect(session.json()).toMatchObject({appId:expectedApp,userId:'42',companyId:'17',role:'user'});
  } finally {
    await app.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
