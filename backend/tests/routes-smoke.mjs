import assert from 'node:assert/strict';
// Anonymous/invalid input only. No valid OTP, quote or booking is submitted.
const base = 'http://127.0.0.1:8080/api/v1';
const cases = [
  ['GET', '/me', 401],
  ['GET', '/support', 401],
  ['GET', '/me/addresses', 401],
  ['GET', '/admin/categories', 401],
  ['GET', '/driver/rides', 401],
  ['GET', '/driver/profile', 401],
  ['GET', '/categories', 200],
  ['POST', '/places/autocomplete', 400],
  ['POST', '/places/details', 400],
  ['POST', '/quotes', 400],
  ['POST', '/auth/otp/request', 400],
  ['POST', '/rides', 401],
];
for (const [method, path, status] of cases) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Cab-Request': '1' },
    ...(method === 'POST' ? { body: '{}' } : {}),
  });
  assert.equal(response.status, status, method + ' ' + path);
}
console.log(
  '12 route registration/auth/validation checks passed; no valid provider request sent.',
);
