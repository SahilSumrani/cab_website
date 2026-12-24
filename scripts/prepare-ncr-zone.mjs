import fs from 'node:fs';
const dir = 'backend/data/service-areas/';
const t = JSON.parse(fs.readFileSync(dir + 'source-districts-2019.topojson'));
const selected = {
  Haryana: [
    'Faridabad',
    'Gurugram',
    'Nuh',
    'Rohtak',
    'Sonipat',
    'Rewari',
    'Jhajjar',
    'Panipat',
    'Palwal',
    'Bhiwani',
    'Charki Dadri',
    'Mahendragarh',
    'Jind',
    'Karnal',
  ],
  'Uttar Pradesh': [
    'Meerut',
    'Ghaziabad',
    'Gautam Buddha Nagar',
    'Bulandshahr',
    'Baghpat',
    'Hapur',
    'Shamli',
    'Muzaffarnagar',
  ],
  Rajasthan: ['Alwar', 'Bharatpur'],
};
const gs = Object.values(t.objects)[0].geometries.filter(
  (g) =>
    g.properties.st_nm === 'Delhi' ||
    selected[g.properties.st_nm]?.includes(g.properties.district),
);
if (gs.length !== 35) throw Error('Expected 35 historical district features; got ' + gs.length);
function arc(i) {
  let x = 0,
    y = 0;
  let a = t.arcs[i < 0 ? ~i : i].map((p) => {
    if (!t.transform) return p;
    x += p[0];
    y += p[1];
    return [
      x * t.transform.scale[0] + t.transform.translate[0],
      y * t.transform.scale[1] + t.transform.translate[1],
    ];
  });
  return i < 0 ? a.reverse() : a;
}
function ring(arcs) {
  return arcs.flatMap((id, i) => arc(id).slice(i ? 1 : 0));
}
function geom(g) {
  if (g.type === 'Polygon') return { type: g.type, coordinates: g.arcs.map(ring) };
  if (g.type === 'MultiPolygon')
    return { type: g.type, coordinates: g.arcs.map((p) => p.map(ring)) };
  throw Error('Unexpected geometry');
}
const fc = {
  type: 'FeatureCollection',
  features: gs.map((g) => ({ type: 'Feature', properties: g.properties, geometry: geom(g) })),
};
fs.writeFileSync(dir + 'delhi-ncr-districts.geojson', JSON.stringify(fc));
const polygons = fc.features.flatMap((f) =>
  f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates,
);
let coords = polygons.flat(2);
const bounds = {
  low: {
    latitude: Math.min(...coords.map((c) => c[1])),
    longitude: Math.min(...coords.map((c) => c[0])),
  },
  high: {
    latitude: Math.max(...coords.map((c) => c[1])),
    longitude: Math.max(...coords.map((c) => c[0])),
  },
};
console.log(JSON.stringify({ features: gs.length, bounds }));
const geometries = JSON.stringify(fc.features.map((f) => f.geometry));
const sql = `\\set ON_ERROR_STOP on\nBEGIN;\nWITH parts AS (SELECT ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(value::text),4326)) AS g FROM jsonb_array_elements($geo$${geometries}$geo$::jsonb)), merged AS (SELECT ST_Multi(ST_CollectionExtract(ST_UnaryUnion(ST_Collect(g)),3)) AS boundary FROM parts) INSERT INTO service_zones(name,boundary,enabled) SELECT 'Delhi NCR',boundary,true FROM merged ON CONFLICT(name) DO UPDATE SET boundary=excluded.boundary,enabled=true;\nCOMMIT;\n`;
fs.writeFileSync(dir + 'load-delhi-ncr.sql', sql);
const p = 'backend/src/providers.js';
let s = fs.readFileSync(p, 'utf8');
s = s.replace(
  'low:{latitude:28.1,longitude:76.6},high:{latitude:29.1,longitude:77.9}',
  `low:{latitude:${bounds.low.latitude},longitude:${bounds.low.longitude}},high:{latitude:${bounds.high.latitude},longitude:${bounds.high.longitude}}`,
);
fs.writeFileSync(p, s);
