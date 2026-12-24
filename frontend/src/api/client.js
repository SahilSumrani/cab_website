export function createApiClient({ base = '/api/v1', fetcher = fetch } = {}) {
  return async (path, body, method) => {
    method ||= body === undefined ? 'GET' : 'POST';
    let response;
    try {
      response = await fetcher(base + path, {
        method,
        credentials: 'include',
        headers: {
          ...(!['GET', 'HEAD'].includes(method) ? { 'X-Cab-Request': '1' } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      throw new Error('Cannot reach Mileway. Check your connection and retry.');
    }
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(
        response.status >= 500
          ? 'Mileway service is unavailable. Please retry later.'
          : data?.error || `Request failed (${response.status})`,
      );
      error.status = response.status;
      throw error;
    }
    if (data === null) throw new Error('Mileway returned an invalid response. Please retry.');
    return data;
  };
}
