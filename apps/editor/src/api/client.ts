import type { TemplateDef } from '@pdf-templates/schema';
export type Assignment = { appId: string; companyId: string; userId: string };
export type Session = Assignment & { role: 'user' | 'master_admin' | 'company_admin' | 'group_admin' | 'branch_admin'; companyWorkspace?:boolean; localAdmin?:true; token: string };
export type Entry = { canEdit?:boolean; id?: string; name: string; revision?: number; template: TemplateDef;
  sample: Record<string, unknown>; assignments?: Assignment[] };
export async function request(path: string, token = '', method = 'GET', body?: unknown) {
  const res = await fetch('/api' + path, { method, headers: {
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: 'Bearer ' + token } : {})
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    const message = await res.json().catch(() => ({}));
    throw new Error(message.error || res.statusText);
  }
  return res;
}
