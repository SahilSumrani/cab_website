import { db, tx } from './core.js';
import { readdir, readFile } from 'node:fs/promises';
try {
  await tx(async (query) => {
    await query('SELECT pg_advisory_xact_lock(826153)');
    await query(
      'CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())',
    );
    for (const file of (await readdir(new URL('../db/', import.meta.url)))
      .filter((x) => x.endsWith('.sql'))
      .sort()) {
      if ((await query('SELECT 1 FROM schema_migrations WHERE name=$1', [file])).rowCount)
        continue;
      await query(await readFile(new URL('../db/' + file, import.meta.url), 'utf8'));
      await query('INSERT INTO schema_migrations(name) VALUES($1)', [file]);
      console.log('Applied', file);
    }
  });
} finally {
  await db.end();
}
