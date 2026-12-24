# Mileway

Delhi NCR ride-request MVP. See [public setup and deployment limitations](docs/public/VERCEL.md) before launch. Local audits/recovery notes are intentionally excluded from public Git history.

## Repository structure

- `frontend/index.html`: customer landing/search.
- `frontend/booking/`: separate booking/review page.
- `frontend/profile/`, `admin/`, `driver/`, `track/`: portal entrypoints.
- `frontend/src/api/`: shared authenticated HTTP transport.
- `frontend/src/screens/`: customer tools and admin forms.
- `frontend/src/`: entry controllers, Places, OTP, location, maps, draft, PWA and styles.
- `frontend/public/`: static assets, manifests, offline/404 pages.
- `backend/src/server.js`: middleware, route registration and realtime lifecycle.
- `backend/src/routes/`: account/auth, places, quotes, rides, admin, driver endpoints.
- `backend/src/services/`: ride visibility and transactional state transitions.
- `backend/src/`: provider adapters, domain helpers, pricing, telemetry and CLIs.
- `backend/db/`: ordered additive SQL migrations.
- `backend/data/service-areas/`: reproducible geometry, source and licences.
- `backend/deploy/`: sample Nginx, DB-role and backup configuration.
- `backend/tests/`: synthetic Redis and anonymous HTTP contract checks.
- `tests/`: functional, DOM and domain regression tests.
- `scripts/`: syntax checks and boundary regeneration.
- `docs/`: contracts, audits, integration instructions and recovery archive.

## Local development and checks

Use existing installed dependencies. `npm run dev` starts Vite on 127.0.0.1:5173 and proxies `/api` and `/socket.io` to localhost:8080. `npm run backend:start` starts a configured backend with its dependencies installed. Backend Docker/environment instructions are in [backend/README.md](backend/README.md).

- `npm test`: mocked functional/DOM/domain tests; no live messages/bookings.
- `npm run check`: all JS syntax checks, tests and frontend production build.
- `npm run build`: six page entrypoints and public assets into `dist/`.

Vite reads `frontend/.env.local` because its root is frontend. Only browser-safe values use `VITE_`; server Maps and OTP keys stay in ignored backend configuration. `frontend/.env.example` documents frontend variables. Never commit secrets.

## Production serving

Serve `dist/` over HTTPS, proxy `/api/` and `/socket.io/` to the API, and apply database migrations before starting dependent code. `backend/deploy/nginx.conf` is an unapplied template with placeholder domain/TLS/release path. It serves Vite static files rather than Next.js. Rebuild the backend image from current source for a release; manual local container copies are not a release process.

`node_modules/` is installed tooling; `dist/` is generated output. Both are ignored, not removed from a running workspace. Keep lockfiles, migrations, licences and recovery copies. The public repository intentionally excludes local credentials, recovery archives and private planning notes. Ignore rules alone do not protect an already-disclosed credential.

Approved pricing, provider configuration and production validation remain required. Local tests do not establish native background GPS or 10k-user capacity.

## Next.js migration and Vercel

Run `npm install` with the root workspace lockfile, then `npm run dev:rider` (3000), `npm run dev:driver` (3001), or `npm run dev:admin` (3002). `npm run typecheck` checks the shared TypeScript UI. Existing `npm run dev` / `npm run build` target the retained Vite frontend. See [Vercel guidance](docs/public/VERCEL.md) and [security notes](SECURITY.md).

The rider booking UI currently includes the five user-supplied Ola vehicle PNGs. They are third-party artwork; obtain reuse rights or replace them before a commercial launch. Required service-area source attribution remains under backend/data/service-areas/. No project-wide open-source licence has been selected by the owner.
