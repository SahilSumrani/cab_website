function unconfigured() {
  const error = new Error('Service area is not configured. Please contact the operator.');
  error.status = 503;
  throw error;
}

export async function requireServiceArea(query) {
  const { rows } = await query(
    'SELECT EXISTS(SELECT 1 FROM service_zones WHERE enabled) AS configured',
  );
  if (!rows[0]?.configured) unconfigured();
}

export async function pointWithinServiceArea(query, point) {
  const { rows } = await query(
    `SELECT
    EXISTS(SELECT 1 FROM service_zones WHERE enabled) AS configured,
    EXISTS(SELECT 1 FROM service_zones WHERE enabled AND
      ST_Covers(boundary,ST_SetSRID(ST_MakePoint($1,$2),4326))) AS ok`,
    [point.lng, point.lat],
  );
  if (!rows[0]?.configured) unconfigured();
  return rows[0].ok;
}
