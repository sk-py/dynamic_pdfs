exports.up = pgm => pgm.sql(`
  ALTER TABLE templates DROP CONSTRAINT templates_source_id_fkey,
    ADD CONSTRAINT templates_source_id_fkey FOREIGN KEY (source_id) REFERENCES templates(id) ON DELETE CASCADE;
`);

exports.down = pgm => pgm.sql(`
  ALTER TABLE templates DROP CONSTRAINT templates_source_id_fkey,
    ADD CONSTRAINT templates_source_id_fkey FOREIGN KEY (source_id) REFERENCES templates(id);
`);
