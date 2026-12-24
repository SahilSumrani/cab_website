# Techverse AI — Delhi NCR Cab Backend

MVP backend for a cab operator. JavaScript (ES modules), Express 5, PostgreSQL/PostGIS, Redis, Socket.IO. No client UI is included.

## Confirmed journey

Guest enters pickup/drop → route, distance, time and category fares → choose a quote → SMS or WhatsApp OTP → book using the same quote cookie → 30-minute pending acceptance/assignment window → admin accepts and manually assigns a compatible verified available driver → driver accepts, arrives, starts, completes → customer sees location, ride history and rating.

A quote lasts 10 minutes (configurable in source). New price required if expired. One active booking per customer, driver and vehicle. The deadline applies to pending and accepted/unassigned bookings; an assigned ride does not automatically expire. Customers can cancel before trip starts. Driver can reject assignment, returning it to the admin queue if time remains. The database enforces constraints in addition to API guards.

## Start on Hostinger VPS

Prerequisites: Ubuntu with Docker Engine and Compose plugin, a domain, HTTPS, and provider accounts. Use one VPS initially. Do not open the database or Redis publicly.

1. Copy .env.example to .env. Generate separate high-entropy secrets with `openssl rand -hex 32`. Set POSTGRES_PASSWORD and POSTGRES_APP_PASSWORD to distinct hex secrets (URL safe), OTP_SECRET to a third secret, NODE_ENV=production, APP_ORIGIN=https://your-domain, TRUST_PROXY=1. Populate provider values. Never commit .env.
2. Run `docker compose up -d --build` and `docker compose logs -f api`. A separate migration job runs automatically; the API connects with a restricted non-owner database role. Check `curl http://127.0.0.1:8080/health/ready`.
3. Create the first admin: `docker compose exec api npm run admin -- 9XXXXXXXXX` (replace with actual unused Indian mobile). Admin logs in with OTP, not a hardcoded password. CLI does not silently promote existing users.
4. Configure service area before exposing booking. Get a licensed, client-approved GeoJSON Polygon or MultiPolygon of the actual serviceable Delhi NCR area, copy it with `docker compose cp boundary.geojson api:/tmp/boundary.geojson`, then `docker compose exec api npm run zone -- "Delhi NCR" /tmp/boundary.geojson`. Both endpoints must lie in enabled polygons. No fabricated boundaries are preloaded; supported cities and cross-border permits are operator decisions. A location rectangle in autocomplete biases/restricts suggestions; PostGIS is the authoritative gate.
5. Via admin endpoints, configure tariffs (disabled by default until operator sets them), create vehicles and verified drivers. Drivers set availability after login. Vehicle/driver verification must be done by the operator.
6. Install/configure Nginx using deploy/nginx.conf, replace domain and TLS paths, provision certificate, validate Nginx config, use firewall with only SSH (restricted), 80/443. Backend listens only on localhost via Compose. Serve the future Next.js frontend from same origin.
7. Enable Places API (New) and Routes API in Google Cloud, then set `GOOGLE_MAPS_SERVER_KEY` in `backend/.env`. Restrict the key to those APIs and to the backend's server IP where practical. Browser map rendering, if added, must use a separate domain-restricted key; never expose the server key.
8. Set up MSG91 OTP template with DLT as applicable and Meta approved copy-code authentication template. Set actual Graph API version supported by your business account, phone number ID, access token, template language/name. Send one channel per request; clients may request the other subject to limits. Provider account approvals and test delivery are required. No real OTP is sent until credentials are configured. Meta webhook endpoint validates signature and acknowledges delivery events; it does not persist or process statuses.
9. Run deploy/backup.sh via daily cron, copy encrypted backups off-site and verify restoration in a separate environment. Monitor /health/ready using Uptime Kuma.

For local development change NODE_ENV to development and APP_ORIGIN to the local frontend origin (default http://localhost:3000); TRUST_PROXY=0 unless behind exactly one trusted local proxy. Compose still requires POSTGRES_PASSWORD and POSTGRES_APP_PASSWORD. Demo OTP delivery is disabled; use mocked tests without live messages. Production explicitly refuses demo mode. Google Maps requires an active server API key. Node without Docker requires installed PostgreSQL with PostGIS and Redis; npm ci, npm run migrate, npm start.

## Client API conventions

Base: /api/v1. All mutations use JSON, `X-Cab-Request: 1`, and browser `credentials: "include"`. Browser requests should use exact APP_ORIGIN. The API sets HttpOnly SameSite=Strict session/guest cookies (Secure over HTTPS in production). Preserve guest cookie across OTP; do not store session tokens in localStorage. No cookie is returned as JSON. Amounts are paise, distance meters, duration seconds, timestamps ISO UTC. Convert paise to rupees in UI. Pagination limit=1..100, offset=0..10000.

Example:

```js
const post = async (path, data) => {
  const r = await fetch('/api/v1'+path, {
    method:'POST', credentials:'include',
    headers:{'Content-Type':'application/json','X-Cab-Request':'1'},
    body:JSON.stringify(data)
  });
  if(!r.ok) throw Error((await r.json()).error);
  return r.status===204 ? null : r.json();
};
const quote = await post('/quotes',{
 pickup:{lat:28.63,lng:77.22,address:'Selected pickup'},
 dropoff:{lat:28.55,lng:77.25,address:'Selected drop'}
});
const challenge = await post('/auth/otp/request',{phone:'9XXXXXXXXX',channel:'whatsapp'});
// render OTP form; replace userCode with user input
await post('/auth/otp/verify',{challengeId:challenge.challengeId,code:userCode});
const selectedQuoteId = quote.options[0].quoteId; // use actual selected category
const ride=await post('/rides',{quoteId:selectedQuoteId});
```

Google Places: generate a UUID session token per autocomplete session, debounce keystrokes, send the same token to place details, then rotate after selection. Routes returns an encoded polyline; distance and duration are used server-side and pricing is never calculated from client-side distance. The polyline is returned in the quote response but not permanently persisted. Reopening a trip requires a separate authorized browser map integration.

Fare = max(minimum, base + ceil(distance_m × rate_per_km / 1000) + ceil(duration_s × rate_per_min / 60) + booking fee). No surge, toll estimation, parking, tax or payment processing implemented. Customer-facing estimates explicitly disclose exclusions. The completed ride retains quoted estimate, not a final audited invoice. Operator must finalize pricing, taxes, toll treatment and policies before launch.

## Live tracking

Driver sends GPS via POST /driver/rides/:id/location every 2–3 seconds while portal active. Payload lat,lng,accuracy and optional heading. Only assigned driver and active ride accepted; latest position expires in 30 seconds. Customer can GET /rides/:id/location or connect Socket.IO and watch ride:
```js
const socket = io({withCredentials:true});
socket.emit('watch_ride',{rideId}, response => console.log(response));
socket.on('ride_update', data => updateMapAndStatus(data));
socket.on('watch_error', () => showReconnect());
```
Socket checks origin, session and ride ownership and streams an authorized snapshot every 2.5s while watched. Redis stores latest only, no permanent GPS history. A missing position means unavailable/stale; display last update time, never fake motion. Frontend interpolates between observed points. This is single VPS MVP (one watch per socket); scale by replacing periodic reads with coordinated fan-out and capacity testing. Background GPS when PWA is suspended/phone locked is not guaranteed; native driver app is a separate phase.

## Security and operational scope

- Parameterized pg SQL, strict Zod request bodies, protected role and resource queries, no client supplied fare, role or driver ID for customer booking. No ORM because PostGIS and row-locking use explicit SQL.
- OTP cryptographic generation, HMAC digest, five-minute expiry, five attempts, per-phone/IP limits, one-time consumption, rotated hashed opaque sessions, logout revocation.
- CSRF: SameSite strict, explicit custom mutation header, exact-origin CORS/Origin checks; HTTPS and Secure cookies in prod.
- SSRF: fixed HTTPS provider origins, bounded inputs, no redirects, provider timeouts. No user-defined remote URL.
- Signed Meta webhook using raw body and constant-time comparison; no unsigned processing.
- XSS: JSON responses, Helmet, no HTML render. Frontend must escape untrusted text and avoid unsafe HTML. No file upload endpoint or public document bucket; add private validated uploads later. No AI or shell execution endpoint, so prompt injection/AI permissions not exposed. No public DB port.
- Admin create/assign/tariff/support changes recorded in audit logs, no public privilege elevation. Admin or driver login via same OTP service; operator must protect phone/provider credentials and consider admin MFA before production.
- This is an MVP codebase, not a security audit. Independent review, dependency scans, permission matrix tests, concurrency/load tests, live OTP tests, backup/restore and applicable transport/privacy compliance are deployment gates.
- OTP notification delivery implemented; booking/driver notifications are API/Socket.IO status updates for active web clients. Outbound SMS/WhatsApp booking notifications, FCM, native apps, payment gateway, driver KYC upload/storage, safety escalation, receipts, and data deletion/retention policies are future integration work. Operator must provide customer support and legal policies prior to public service.
- Do not treat user-supplied GPS as proof of real physical presence. No route matching, spoof prevention, or toll automation.
- Provider references: https://docs.msg91.com/en/otp/sendotp ; https://developers.google.com/maps/documentation/places/web-service/place-autocomplete ; https://developers.google.com/maps/documentation/routes ; https://developers.facebook.com/docs/whatsapp
