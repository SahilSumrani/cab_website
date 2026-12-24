# Mileway backend demo on Render

Deployment preparation only. Do not import a local `.env` wholesale into the rider project. The Express API, PostGIS database and Redis must run separately. A Vercel variable does not start these services. Never copy local database data or credentials into a public repository.

## Services to review in the connected Render workspace

- A Docker web service from this repository, root directory `backend`, Dockerfile `Dockerfile`, health check `/health/ready`. The existing server binds `0.0.0.0` and uses the host-provided `PORT`. Do not use Docker Compose on Render or override the command to launch the frontend.
- A PostgreSQL instance supporting PostGIS, in the same region. Check extension availability before provisioning. Use a fresh demo database rather than uploading the local database.
- A Redis-compatible Key Value instance in the same region. Keep database and Redis access private. Review instance plans, persistence, expiration and costs before creating resources.

## Backend variables: enter privately in Render

`DATABASE_URL`, `REDIS_URL`, `OTP_SECRET`, `GOOGLE_MAPS_SERVER_KEY`, `NODE_ENV=production`, `OTP_DEMO=false`, `APP_ORIGIN` and optionally comma-separated `APP_ORIGINS` for the exact rider/driver/admin HTTPS origins. Check proxy hop configuration before setting `TRUST_PROXY`; do not blindly trust forwarded headers.

For MSG91 WhatsApp: `MSG91_AUTH_KEY`, `OTP_WHATSAPP_PROVIDER=msg91`, `MSG91_WHATSAPP_NUMBER`, `MSG91_WHATSAPP_TEMPLATE`, `MSG91_WHATSAPP_LANGUAGE`, `MSG91_WHATSAPP_NAMESPACE`, `MSG91_WHATSAPP_COMPONENTS_JSON`. The last value must match approved template components; never invent its structure. SMS also needs `MSG91_TEMPLATE_ID` and applicable approval. No provider credentials belong in `NEXT_PUBLIC_*`.

The compose-only `POSTGRES_PASSWORD` and `POSTGRES_APP_PASSWORD` are not Render managed-database setup variables. Do not paste local Docker connection URLs (`db`, `redis`, localhost) into hosted services.

Run `node src/migrate.js` with an appropriately privileged migration connection, then use a restricted application database connection for runtime. Review `src/migrate.js`, database SQL and local role setup before applying to Render; the local Docker database bootstrap does not run on a managed database automatically. Do not grant the runtime database owner privileges merely to bypass a migration failure.

## Vercel frontend wiring

After the backend passes readiness, set `API_INTERNAL_URL` in each frontend project to the backend public HTTPS base URL, without `/api/v1` or a trailing slash. This makes HTTP API calls same-origin through the existing Next rewrite. Rebuild after changing it.

Set a separate domain-restricted `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` only for browser map rendering. Keep the server key on Render. Server key restrictions must allow the actual backend egress, not the local PC IP.

Realtime still needs a verified hosting/authentication path: a separate Render Socket.IO origin will not automatically receive host-only Vercel session cookies. Do not weaken cookie, CORS or per-ride authorization. Keep authenticated HTTP tracking polling as the fallback until secure cross-origin or same-origin websocket delivery is proven.

## Functional demo gates

1. `/health/ready` returns 200; frontend `/api/v1/me` returns JSON 401 while signed out, rather than a Vercel private-DNS error.
2. Google autocomplete/details/route calls succeed with public test landmarks; no key values appear in output.
3. Load approved coverage and tariffs into the fresh database. Local coverage is not automatically copied to Render. Do not invent prices or treat an empty category response as available rides.
4. Provision the operator admin and a consenting test driver/vehicle; confirm category compatibility and availability. Do not fabricate KYC verification or promote arbitrary accounts.
5. Check rider, driver and admin pages on desktop/mobile. Verify guest quote cookies survive login, quote expiry, cancellation and stale-location handling.
6. OTP tests remain mocked until the user explicitly authorizes a test recipient/channel. An actual demo booking, driver assignment, start and completion must be deliberate actions in the isolated demo environment, not a test hitting production data.

Local inspection before deployment found API/PostGIS/Redis healthy, one enabled coverage zone, zero enabled tariffs, zero drivers and zero vehicles. Google server-key presence was checked without reading its value; validity was not tested. MSG91 configuration was absent in the running local API. These facts do not establish hosted readiness.

References: https://render.com/docs/docker ; https://render.com/docs/web-services ; https://render.com/docs/postgresql-extensions ; https://render.com/docs/key-value
