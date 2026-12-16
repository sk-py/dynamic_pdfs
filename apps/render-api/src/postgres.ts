import { Pool, type PoolClient } from "pg";
import { legacyOrigins } from "./integrations";
import {
  fail,
  type Assignment,
  type Draft,
  type Principal,
} from "./templateService";

export type Grant = {
  kind: "role" | "user";
  subject: string;
  branch: string;
  permission: "view" | "edit";
};
export const roles = [
  "group_admin",
  "company_admin",
  "branch_admin",
  "user",
] as const;
const context = (p: Principal) => [
  p.appId,
  p.companyId,
  p.role,
  p.userId || null,
  p.branchId ?? "",
];
const access = `(l.app_id=$1 AND l.host_id=$2 AND EXISTS (
  SELECT 1 FROM template_grants g WHERE g.template_id=t.id
  AND ((g.kind='role' AND g.subject=$3) OR (g.kind='user' AND g.subject=$4))
  AND (g.branch='' OR g.branch=$5) PERMISSION))`;
const visible =
  "($3='master_admin' OR " + access.replace("PERMISSION", "") + ")";
const editable =
  "($3='master_admin' OR " +
  access.replace("PERMISSION", "AND g.permission='edit'") +
  ")";
const fromTemplates =
  " FROM templates t LEFT JOIN application_companies l ON l.id=t.link_id ";

export class PgStore {
  constructor(readonly pool: Pool) {}
  async transaction<T>(work: (c: PoolClient) => Promise<T>) {
    const c = await this.pool.connect();
    try {
      await c.query("BEGIN");
      const value = await work(c);
      await c.query("COMMIT");
      return value;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  async resolve(p: Principal): Promise<Principal> {
    const result = await this.pool.query(
      `SELECT l.id, a.role AS authority, u.role AS override
      FROM applications app LEFT JOIN authority_roles a ON a.app_id=app.id AND a.authority=$3
      LEFT JOIN application_companies l ON l.app_id=app.id AND l.host_id=$2
      LEFT JOIN user_roles u ON u.link_id=l.id AND u.user_id=$4 WHERE app.id=$1`,
      [p.appId, p.companyId, p.authority ?? p.role, p.userId || null],
    );
    const row = result.rows[0];
    if (row?.authority === "master_admin")
      return { ...p, role: "master_admin" };
    if (!row?.id) fail(403, "Register this company and application first");
    return { ...p, role: row.override ?? row.authority ?? "user" };
  }
  async list(p: Principal) {
    return (
      await this.pool.query(
        'SELECT t.id,t.name,t.revision,l.app_id AS "appId",l.host_id AS "companyId",' +
          editable +
          ' AS "canEdit"' +
          fromTemplates +
          "WHERE " +
          visible +
          " ORDER BY t.name,t.id",
        context(p),
      )
    ).rows;
  }
  async get(p: Principal, id: string) {
    const row = (
      await this.pool.query(
        'SELECT t.*,l.host_id AS "ownerCompanyId",' +
          editable +
          ' AS "canEdit"' +
          fromTemplates +
          "WHERE t.id=$6 AND " +
          visible,
        [...context(p), id],
      )
    ).rows[0];
    if (!row) fail(404, "Template not found");
    return { ...row, assignments: [] as Assignment[] };
  }
  async forRender(id: string, appId: string, companyId: string) {
    const row = (
      await this.pool.query(
        "SELECT t.template" +
          fromTemplates +
          "WHERE t.id=$1 AND l.app_id=$2 AND l.host_id=$3",
        [id, appId, companyId],
      )
    ).rows[0];
    return (
      row?.template ??
      fail(404, "Template not found for this application and company")
    );
  }
  async save(
    p: Principal,
    d: Draft,
    id?: string,
    revision?: number,
    assignments?: Assignment[],
  ) {
    if (assignments) fail(400, "Manage grants in Administration");
    if (!id) {
      if (p.role !== "master_admin")
        fail(403, "Master admin required to create a source");
      return (
        await this.pool.query(
          "INSERT INTO templates(name,template,sample) VALUES($1,$2,$3) RETURNING id,revision",
          [d.name, d.template, d.sample],
        )
      ).rows[0];
    }
    const row = (
      await this.pool.query(
        `UPDATE templates SET name=$8,template=$9,sample=$10,revision=revision+1
      WHERE id IN (SELECT t.id ${fromTemplates} WHERE t.id=$6 AND ${editable}) AND revision=$7 RETURNING id,revision`,
        [...context(p), id, revision, d.name, d.template, d.sample],
      )
    ).rows[0];
    if (row) return row;
    if (!(await this.get(p, id)).canEdit) fail(403, "Edit permission required");
    return fail(409, "Reopen the latest revision before saving");
  }
  async remove(id: string) {
    const result = await this.pool.query("DELETE FROM templates WHERE id=$1", [
      id,
    ]);
    if (!result.rowCount) fail(404, "Template not found");
  }
  async frameOrigins(): Promise<string[]> {
    const result = await this.pool.query<{
      id: string;
      origins: string[] | null;
    }>("SELECT id,origins FROM applications ORDER BY id");
    return [
      ...new Set(
        result.rows.flatMap(
          (app) => app.origins ?? (app.id === "crm" ? legacyOrigins() : []),
        ),
      ),
    ];
  }
  async adminData() {
    const queries = [
      "SELECT id, origins, key_managed AS managed, key_hash IS NOT NULL AS active FROM applications ORDER BY id",
      "SELECT id,name FROM companies ORDER BY name",
      'SELECT id,company_id AS "companyId",app_id AS "appId",host_id AS "hostId" FROM application_companies ORDER BY app_id',
      'SELECT app_id AS "appId",authority,role FROM authority_roles ORDER BY app_id,authority',
      'SELECT link_id AS "linkId",user_id AS "userId",role FROM user_roles ORDER BY link_id,user_id',
      'SELECT id,name,link_id AS "linkId",source_id AS "sourceId" FROM templates ORDER BY name',
      'SELECT template_id AS "templateId",kind,subject,branch,permission FROM template_grants ORDER BY template_id,subject',
    ];
    const [apps, companies, links, authorities, users, templates, grants] =
      await Promise.all(
        queries.map(async (sql) => (await this.pool.query(sql)).rows),
      );
    return {
      apps: apps.map((app) => ({
        id: app.id,
        origins: app.origins ?? (app.id === "crm" ? legacyOrigins() : []),
        active:
          app.active ||
          (!app.managed &&
            ["crm", "hr", "ecom"].includes(app.id) &&
            !!process.env[app.id.toUpperCase() + "_SERVICE_KEY"]),
      })),
      companies,
      links,
      authorities,
      users,
      templates,
      grants,
    };
  }
  async company(
    name: string,
    links: { appId: string; hostId: string }[],
    id?: string,
  ) {
    return this.transaction(async (c) => {
      const record = id
        ? await c.query(
            "UPDATE companies SET name=$2 WHERE id=$1 RETURNING id",
            [id, name],
          )
        : await c.query("INSERT INTO companies(name) VALUES($1) RETURNING id", [
            name,
          ]);
      const companyId = record.rows[0]?.id ?? fail(404, "Company not found");
      for (const link of links) {
        await c.query(
          `INSERT INTO application_companies(company_id,app_id,host_id) VALUES($1,$2,$3)
          ON CONFLICT(company_id,app_id) DO UPDATE SET host_id=EXCLUDED.host_id`,
          [companyId, link.appId, link.hostId],
        );
      }
      await c.query(
        "DELETE FROM application_companies WHERE company_id=$1 AND NOT(app_id=ANY($2::text[]))",
        [companyId, links.map((l) => l.appId)],
      );
      return { id: companyId };
    });
  }
  async grants(c: PoolClient, id: string, grants: Grant[]) {
    await c.query("DELETE FROM template_grants WHERE template_id=$1", [id]);
    for (const g of grants)
      await c.query(
        "INSERT INTO template_grants(template_id,kind,subject,branch,permission) VALUES($1,$2,$3,$4,$5)",
        [id, g.kind, g.subject, g.branch, g.permission],
      );
  }
  async copy(source: string, link: string, name: string, grants: Grant[]) {
    return this.transaction(async (c) => {
      const row = (
        await c.query(
          `INSERT INTO templates(name,template,sample,link_id,source_id,source_revision)
        SELECT $3,template,sample,$2,id,revision FROM templates WHERE id=$1 AND link_id IS NULL RETURNING id`,
          [source, link, name],
        )
      ).rows[0];
      if (!row) fail(404, "Source template not found");
      await this.grants(c, row.id, grants);
      return row;
    });
  }
}
