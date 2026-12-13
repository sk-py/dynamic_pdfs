exports.up = pgm => pgm.sql(`
  ALTER TABLE applications ADD COLUMN origins text[], ADD COLUMN key_hash text UNIQUE,
    ADD COLUMN key_managed boolean NOT NULL DEFAULT false;
  CREATE TABLE admin_launch_codes (digest text PRIMARY KEY, expires_at timestamptz NOT NULL);
`);
exports.down = pgm => pgm.sql(`
  DROP TABLE admin_launch_codes;
  ALTER TABLE applications DROP COLUMN origins, DROP COLUMN key_hash, DROP COLUMN key_managed;
`);
