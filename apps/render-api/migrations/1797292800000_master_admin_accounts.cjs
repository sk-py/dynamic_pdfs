exports.up = pgm => pgm.sql(`
  CREATE TABLE master_admin_accounts (
    username text PRIMARY KEY CHECK (username = lower(username) AND username <> 'admin'),
    salt text NOT NULL,
    password_hash text NOT NULL
  );
`);
exports.down = pgm => pgm.sql('DROP TABLE master_admin_accounts');
