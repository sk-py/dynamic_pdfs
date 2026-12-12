import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { PgStore } from '../src/postgres';
import { seed } from '../src/templateService';
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before importing');
const pool = new Pool({connectionString:process.env.DATABASE_URL});
try {
  let records: Awaited<ReturnType<typeof seed>>;
  try {
    records = JSON.parse(await readFile(process.env.PDF_DB_PATH || new URL('../db.json', import.meta.url),'utf8')).templates;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    records = await seed();
  }
  await new PgStore(pool).transaction(async c=>{
    for (const r of records) {
      await c.query('INSERT INTO templates(id,name,template,sample,revision) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',[r.id,r.name,r.template,r.sample,r.revision]);
      if (r.assignments?.length) console.log('Review legacy assignments for source:',r.id);
    }
  });
  console.log('Processed',records.length,'source templates. Existing PostgreSQL revisions were preserved.');
} finally { await pool.end(); }
