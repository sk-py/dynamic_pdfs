exports.up = pgm => pgm.sql(`
  CREATE TABLE editor_launch_codes (
    digest text PRIMARY KEY, principal jsonb NOT NULL, expires_at timestamptz NOT NULL
  );
  CREATE INDEX ON editor_launch_codes (expires_at);
`);
exports.down = pgm => pgm.dropTable('editor_launch_codes');
