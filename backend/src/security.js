function normalizeOrigin(value, production) {
  const trimmed = value.trim();
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    throw Error('Invalid APP_ORIGIN or APP_ORIGINS entry');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    (production && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (trimmed !== url.origin && trimmed !== url.origin + '/')
  ) {
    throw Error('APP_ORIGIN and APP_ORIGINS must contain HTTPS origins only in production');
  }
  return url.origin;
}

export function allowedOriginSet(primary, additional = '', production = false) {
  const values = [primary, ...additional.split(',')].map((value) => value.trim()).filter(Boolean);
  if (!values.length) throw Error('APP_ORIGIN is required');
  const origins = new Set(values.map((value) => normalizeOrigin(value, production)));
  if (!production)
    for (const local of [
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
    ])
      origins.add(local);
  return origins;
}

export function mutationSourceAllowed(origin, fetchSite, allowedOrigins) {
  if (origin) return allowedOrigins.has(origin);
  return fetchSite !== 'cross-site';
}
