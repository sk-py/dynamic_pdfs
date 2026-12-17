import type { TemplateDef } from '@pdf-templates/schema';
export type Assignment = { appId: string; companyId: string; userId: string };
export type Session = Assignment & { role: 'user' | 'master_admin' | 'company_admin' | 'group_admin' | 'branch_admin'; companyWorkspace?:boolean; localAdmin?:true; token: string; refreshToken:string };
export type Entry = { canEdit?:boolean; id?: string; name: string; revision?: number; template: TemplateDef;
  sample: Record<string, unknown>; assignments?: Assignment[] };
const embedded = window.parent !== window;
const storageKey = 'pdf-editor.auth.v1.'+(embedded ? 'embed.'+(document.referrer ? new URL(document.referrer).origin : '') : 'standalone');
let active:Session|undefined;
let currentAccess='';
let renewal:Promise<string>|undefined;
export function rememberSession(session?:Session) {
  active=session;
  currentAccess=session?.token ?? '';
  renewal=undefined;
  try {
    if(session) sessionStorage.setItem(storageKey,JSON.stringify(session));
    else sessionStorage.removeItem(storageKey);
  } catch { /* Storage may be disabled in embedded browsers. */ }
}
export function restoreSession():Session|undefined {
  if(embedded && (!document.referrer || performance.getEntriesByType('navigation')[0]?.toJSON().type!=='reload')) return;
  try {
    const stored=JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    if(stored?.refreshToken && typeof stored.token==='string') {
      const payload=stored.refreshToken.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      if(JSON.parse(atob(payload)).exp*1000>Date.now()) {
        rememberSession(stored);
        return stored;
      }
    }
  } catch { /* Start with the normal login or launcher. */ }
  rememberSession();
}
async function send(path:string,token:string,method:string,body?:unknown) {
  return fetch('/api' + path, { method, headers: {
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: 'Bearer ' + token } : {})
  }, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function renew(session:Session) {
  const response=await send('/v1/editor/refresh',session.refreshToken,'POST');
  if(!response.ok) throw new Error(response.status===401?'Editor sign-in expired. Sign in again.':'Unable to renew editor access. Retry the request.');
  const {token}=await response.json();
  if(active!==session) throw new Error('Editor login changed');
  currentAccess=token;
  try {sessionStorage.setItem(storageKey,JSON.stringify({...session,token}));} catch { /* Memory remains usable. */ }
  return token as string;
}
export async function request(path: string, token = '', method = 'GET', body?: unknown) {
  const session=token && token===active?.token ? active : undefined;
  const sent=session?currentAccess:token;
  let res=await send(path,sent,method,body);
  if(res.status===401 && session && active===session) {
    if(sent===currentAccess) {
      renewal ??= renew(session).finally(()=>{if(active===session)renewal=undefined});
      await renewal;
    }
    if(active!==session) throw new Error('Editor login changed');
    res=await send(path,currentAccess,method,body);
  }
  if (!res.ok) {
    const message = await res.json().catch(() => ({}));
    throw new Error(message.error || res.statusText);
  }
  return res;
}
