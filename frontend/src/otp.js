export function normalizePhone(value) {
  const digits = String(value ?? '');
  if (!/^[6-9]\d{9}$/.test(digits))
    throw new Error(
      'Enter a valid Indian mobile number: exactly 10 digits, starting with 6, 7, 8 or 9.',
    );
  return '+91' + digits;
}
export async function requestOtp(value, { base = '/api/v1', fetcher = fetch } = {}) {
  const phone = normalizePhone(value);
  let response;
  try {
    response = await fetcher(base + '/auth/otp/request', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
      body: JSON.stringify({ phone: phone.slice(3), channel: 'whatsapp' }),
    });
  } catch {
    throw new Error('Cannot reach the booking service. Please try again later.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 429)
      throw new Error('Too many code requests. Please wait before trying again.');
    if (response.status === 503)
      throw new Error(
        'WhatsApp verification is not configured or is temporarily unavailable. Please contact support.',
      );
    if (response.status >= 500)
      throw new Error('The booking service is unavailable. Please try again later.');
    throw new Error(
      data?.error || 'Could not send a verification code. Please check your number.',
    );
  }
  if (!data?.challengeId)
    throw new Error(
      'The booking service returned an invalid verification response. Please try again later.',
    );
  return { ...data, phone };
}
