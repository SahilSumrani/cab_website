export function providerFailure(url, status, data) {
  const host = new URL(url).hostname;
  const google = host === 'places.googleapis.com' || host === 'routes.googleapis.com';
  const service = host === 'places.googleapis.com' ? 'Google Places' : 'Google Routes';
  const reasons = (data?.error?.details || []).map((detail) => detail?.reason);
  if (google) {
    if (reasons.includes('API_KEY_SERVICE_BLOCKED'))
      return {
        status: 503,
        message:
          service +
          ' is blocked by the server key API restrictions. The operator must authorize this API on the server key.',
      };
    if (reasons.includes('SERVICE_DISABLED'))
      return {
        status: 503,
        message: service + ' is not enabled for the configured Google Cloud project.',
      };
    if (reasons.some((reason) => ['BILLING_DISABLED', 'BILLING_NOT_ACTIVE'].includes(reason)))
      return { status: 503, message: service + ' billing is not active. Contact the operator.' };
    if (reasons.some((reason) => ['API_KEY_INVALID', 'API_KEY_EXPIRED'].includes(reason)))
      return {
        status: 503,
        message: service + ' server credentials are invalid or expired. Contact the operator.',
      };
    if (
      reasons.some((reason) =>
        ['API_KEY_HTTP_REFERRER_BLOCKED', 'API_KEY_IP_ADDRESS_BLOCKED'].includes(reason),
      )
    )
      return {
        status: 503,
        message:
          service + ' rejected the server key application restrictions. Contact the operator.',
      };
    if (status === 429)
      return { status: 503, message: service + ' quota is exhausted. Please retry later.' };
    if (status === 403)
      return {
        status: 503,
        message:
          service +
          ' access was denied. The operator must check API enablement, key restrictions and billing.',
      };
    return {
      status: 502,
      message: service + ' could not complete the request. Please retry later.',
    };
  }
  return {
    status: 502,
    message:
      'Verification provider rejected the request. Contact support or select another configured channel.',
  };
}
