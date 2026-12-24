import { db, q } from './core.js';
import { readFile } from 'node:fs/promises';
try {
  const name = process.argv[2],
    file = process.argv[3];
  if (!name || !file) throw Error('Usage: npm run zone -- NAME boundary.geojson');
  const data = JSON.parse(await readFile(file, 'utf8'));
  const g = data.type === 'Feature' ? data.geometry : data;
  if (!['Polygon', 'MultiPolygon'].includes(g.type))
    throw Error('Expected Polygon or MultiPolygon geometry');
  await q(
    'INSERT INTO service_zones(name,boundary) VALUES($1,ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($2),4326))) ON CONFLICT(name) DO UPDATE SET boundary=excluded.boundary',
    [name, JSON.stringify(g)],
  );
  console.log('Service zone saved');
} finally {
  await db.end();
}
