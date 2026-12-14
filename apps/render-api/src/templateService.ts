import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { TemplateDef } from '@pdf-templates/schema';

export type Assignment = { appId: string; companyId: string; userId: string };
export type Principal = Assignment & { localAdmin?:true; authority?:string; branchId?:string; role: 'user' | 'master_admin' | 'group_admin' | 'company_admin' | 'branch_admin' };
export type Draft = { name: string; template: TemplateDef; sample: Record<string, unknown> };
type Entry = Draft & { id: string; revision: number; assignments: Assignment[] };

export function fail(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode });
}

export async function seed(): Promise<Entry[]> {
  return Promise.all(['invoice', 'service-breakdown'].map(async id => {
    const read = async (suffix: string) => JSON.parse(await readFile(new URL('../templates/' + id + suffix, import.meta.url), 'utf8'));
    return { id, revision: 1, name: id === 'invoice' ? 'Invoice' : 'Service Breakdown', assignments: [],
      template: await read('.template.json'), sample: await read('.sample.json') };
  }));
}

export class TemplateService {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private path = process.env.PDF_DB_PATH || fileURLToPath(new URL('../db.json', import.meta.url))) {}

  private transaction<T>(operation: (entries: Entry[]) => T, write = false): Promise<T> {
    const task = this.queue.then(async () => {
      let entries: Entry[];
      let initialize = false;
      try { entries = JSON.parse(await readFile(this.path, 'utf8')).templates; }
      catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        entries = await seed();
        initialize = true;
      }
      const result = operation(entries);
      if (write || initialize) {
        const tmp = this.path + '.tmp';
        await writeFile(tmp, JSON.stringify({ templates: entries }, null, 2));
        await rename(tmp, this.path);
      }
      return result;
    });
    this.queue = task.catch(() => {});
    return task;
  }

  private visible(entry: Entry, p: Principal) {
    return p.role === 'master_admin' || entry.assignments.some(a =>
      a.appId === p.appId && a.companyId === p.companyId && a.userId === p.userId);
  }

  list(p: Principal) {
    return this.transaction(rows => rows.filter(r => this.visible(r, p)).map(({ id, name, revision }) => ({ id, name, revision })));
  }
  get(p: Principal, id: string) {
    return this.transaction(rows => rows.find(r => r.id === id && this.visible(r, p)) ?? fail(404, 'Template not found'));
  }
  forRender(id: string, appId: string, companyId: string) {
    return this.transaction(rows => rows.find(r => r.id === id && r.assignments.some(a =>
      a.appId === appId && a.companyId === companyId))?.template ?? fail(404, 'Template not found'));
  }
  remove(id:string) {
    return this.transaction(rows => {
      const index = rows.findIndex(row => row.id === id);
      if (index === -1) fail(404,'Template not found');
      rows.splice(index,1);
    }, true);
  }
  save(p: Principal, draft: Draft, id?: string, revision?: number, assignments?: Assignment[]) {
    return this.transaction(rows => {
      if (assignments && p.role !== 'master_admin') fail(403, 'Master admin required');
      const own = { appId: p.appId, companyId: p.companyId, userId: p.userId };
      if (!id) {
        const entry = { ...draft, id: randomUUID(), revision: 1, assignments: assignments ?? [own] };
        rows.push(entry);
        return entry;
      }
      const entry = rows.find(r => r.id === id && this.visible(r, p)) ?? fail(404, 'Template not found');
      if (entry.revision !== revision) fail(409, 'Another user saved changes. Reopen the template before saving.');
      Object.assign(entry, draft, { revision: entry.revision + 1, assignments: assignments ?? entry.assignments });
      return entry;
    }, true);
  }
}
