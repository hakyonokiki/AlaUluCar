import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { pool, transaction } from '../server/postgres.js';

export async function migrate(db) {
  const directory = new URL('./migrations/', import.meta.url);
  const files = (await readdir(directory)).filter(name => /^\d+_.+\.sql$/.test(name)).sort();
  await transaction(db, async client => {
    await client.query('SELECT pg_advisory_xact_lock(867321001)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map(row => row.name));
    for (const file of files) {
      if (applied.has(file)) continue;
      await client.query(await readFile(new URL(file, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = pool();
  try {
    await migrate(db);
    console.log('Миграции PostgreSQL применены.');
  } finally {
    await db.end();
  }
}
