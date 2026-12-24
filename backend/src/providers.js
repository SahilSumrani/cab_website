import { providerFailure } from './provider-errors.js';
import { buildWhatsAppOtp } from './msg91.js';
import { fail } from './core.js';
async function request(url, options) {
  let r;
  try {
    r = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });
  } catch {
    fail(502, 'External service unavailable');
  }
  let data;
  try {
    data = await r.json();
  } catch {
    fail(502, 'Invalid provider response');
  }
  if (!r.ok) {
    const error = providerFailure(url, r.status, data);
    fail(error.status, error.message);
  }
  return data;
}
function env(k) {
  const v = process.env[k];
  if (!v) fail(503, 'Provider not configured');
  return v;
}
export async function deliverOtp(channel, phone, code) {
  if (process.env.NODE_ENV !== 'production' && process.env.OTP_DEMO === 'true') {
    fail(503, 'Demo OTP delivery is disabled');
  }
  if (channel === 'sms') {
    const params = new URLSearchParams({
      mobile: phone.slice(1),
      template_id: env('MSG91_TEMPLATE_ID'),
      otp: code,
      otp_expiry: '5',
    });
    const data = await request('https://control.msg91.com/api/v5/otp?' + params, {
      method: 'POST',
      headers: { authkey: env('MSG91_AUTH_KEY'), 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (data.type !== 'success') fail(502, 'SMS delivery rejected');
  } else if (process.env.OTP_WHATSAPP_PROVIDER !== 'meta') {
    let components;
    try {
      components = JSON.parse(env('MSG91_WHATSAPP_COMPONENTS_JSON'));
    } catch {
      fail(503, 'MSG91 WhatsApp template components are not configured');
    }
    let body;
    try {
      body = buildWhatsAppOtp(
        {
          integratedNumber: env('MSG91_WHATSAPP_NUMBER'),
          template: env('MSG91_WHATSAPP_TEMPLATE'),
          language: env('MSG91_WHATSAPP_LANGUAGE'),
          namespace: env('MSG91_WHATSAPP_NAMESPACE'),
          components,
        },
        phone,
        code,
      );
    } catch {
      fail(503, 'MSG91 WhatsApp template configuration is incomplete');
    }
    const data = await request(
      'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/',
      {
        method: 'POST',
        headers: { authkey: env('MSG91_AUTH_KEY'), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    if (data.status !== 'success' && data.type !== 'success')
      fail(502, 'WhatsApp delivery rejected');
  } else {
    const version = env('META_GRAPH_VERSION'),
      id = env('META_PHONE_NUMBER_ID');
    if (!/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(id))
      fail(503, 'Invalid provider configuration');
    const param = { type: 'text', text: code };
    const data = await request('https://graph.facebook.com/' + version + '/' + id + '/messages', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env('META_ACCESS_TOKEN'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone.slice(1),
        type: 'template',
        template: {
          name: env('META_AUTH_TEMPLATE'),
          language: { code: process.env.META_LANGUAGE || 'en_US' },
          components: [
            { type: 'body', parameters: [param] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [param] },
          ],
        },
      }),
    });
    if (!data.messages?.length) fail(502, 'WhatsApp delivery rejected');
  }
}
function mapsHeaders(mask) {
  return {
    'Content-Type': 'application/json',
    'X-Goog-Api-Key': env('GOOGLE_MAPS_SERVER_KEY'),
    'X-Goog-FieldMask': mask,
  };
}
export async function autocomplete(input, sessionToken) {
  const data = await request('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: mapsHeaders('suggestions.placePrediction.placeId,suggestions.placePrediction.text'),
    body: JSON.stringify({
      input,
      sessionToken,
      includedRegionCodes: ['in'],
      locationRestriction: {
        rectangle: {
          low: { latitude: 26.70603834806781, longitude: 75.47414086632855 },
          high: { latitude: 29.99327913572707, longitude: 78.47854290561334 },
        },
      },
    }),
  });
  return (data.suggestions || [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .map((s) => ({ placeId: s.placeId, text: s.text.text }));
}
export async function place(id, sessionToken) {
  const data = await request(
    'https://places.googleapis.com/v1/places/' +
      encodeURIComponent(id) +
      '?' +
      new URLSearchParams({ sessionToken }),
    { headers: mapsHeaders('id,formattedAddress,location') },
  );
  if (!data.location) fail(404, 'Place not found');
  return {
    placeId: data.id || id,
    address: data.formattedAddress,
    lat: data.location.latitude,
    lng: data.location.longitude,
  };
}
export async function route(a, b) {
  const waypoint = (p) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
  const data = await request('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: mapsHeaders('routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline'),
    body: JSON.stringify({
      origin: waypoint(a),
      destination: waypoint(b),
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
    }),
  });
  const r = data.routes?.[0];
  const d = r?.distanceMeters,
    s = Math.ceil(Number(r?.duration?.replace(/s$/, '')));
  if (
    !Number.isInteger(d) ||
    d <= 0 ||
    !Number.isSafeInteger(s) ||
    s <= 0 ||
    !r.polyline?.encodedPolyline
  )
    fail(422, 'No driving route found');
  return { distanceM: d, durationS: s, encodedPolyline: r.polyline.encodedPolyline };
}
