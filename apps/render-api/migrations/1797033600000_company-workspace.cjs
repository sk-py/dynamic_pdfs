exports.up = pgm => pgm.sql(`
CREATE TYPE pdf_role AS ENUM ('master_admin','group_admin','company_admin','branch_admin','user');
CREATE TABLE applications (id text PRIMARY KEY);
INSERT INTO applications VALUES ('crm'),('hr'),('ecom');
CREATE TABLE companies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE application_companies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies,
 app_id text NOT NULL REFERENCES applications, host_id text NOT NULL,
 UNIQUE(company_id,app_id), UNIQUE(app_id,host_id)
);
CREATE TABLE authority_roles (
 app_id text REFERENCES applications, authority text, role pdf_role NOT NULL, PRIMARY KEY(app_id,authority)
);
INSERT INTO authority_roles SELECT id,'MASTER_ADMIN','master_admin' FROM applications;
CREATE TABLE user_roles (
 link_id uuid REFERENCES application_companies ON DELETE CASCADE, user_id text, role pdf_role NOT NULL CHECK(role <> 'master_admin'),
 PRIMARY KEY(link_id,user_id)
);
CREATE TABLE templates (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, name text NOT NULL, template jsonb NOT NULL, sample jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 1, link_id uuid REFERENCES application_companies,
 source_id text REFERENCES templates, source_revision integer,
 CHECK ((source_id IS NULL) = (link_id IS NULL)), CHECK ((source_revision IS NULL) = (source_id IS NULL)),
 UNIQUE(link_id,source_id,name)
);
CREATE TABLE template_grants (
 template_id text REFERENCES templates ON DELETE CASCADE, kind text CHECK(kind IN ('role','user')), subject text,
 branch text NOT NULL DEFAULT '', permission text NOT NULL CHECK(permission IN ('view','edit')),
 PRIMARY KEY(template_id,kind,subject,branch)
);
`);
exports.down = pgm => pgm.sql('DROP TABLE template_grants,templates,user_roles,authority_roles,application_companies,companies,applications; DROP TYPE pdf_role;');
