# Vercel preparation

This repository contains a partially migrated website, not a launch-ready deployment.

## Frontend projects

Create separate Vercel projects later, using the Next.js preset:

| Project | Root directory | Build command |
| --- | --- | --- |
| Rider | apps/rider-web | npm run build |
| Driver | apps/driver-web | npm run build |
| Admin | apps/admin-web | npm run build |

Use the committed repository-root npm workspace lockfile. For the rider preview, use these settings:

- Framework preset: Next.js.
- Root directory: `apps/rider-web`.
- Include source files outside the Root Directory: enabled (shared UI, root lockfile and build runner live outside the app).
- Install command, executed from the app root: `cd ../.. && npm ci --include=dev --workspaces --include-workspace-root`.
- Build command: `npm run build` (executed in `apps/rider-web`).
- Output directory: leave the Next.js default; do not set `dist`.
- Node.js: 24.x, matching the tested local runtime; the backend image remains separate.

Do not set an install override using `--omit=dev`, `--production`, `NPM_CONFIG_PRODUCTION=true` or `NPM_CONFIG_OMIT=dev`. Build tooling is needed even for production builds. The explicit `--include=dev` command keeps those tools in the install. Each app declares its PostCSS plugin and TypeScript build tools; `packages/ui` declares Tailwind because its CSS imports it. The lockfile contains those workspace declarations. No new package versions are introduced by this fix.

For driver/admin projects use their root directories in the table with the same root-relative install command. Do not use the repository-root `npm run build` for a Next.js deployment: that command still targets Vite. After the reviewed fix is eventually pushed, use a fresh Vercel build without reusing the failed install cache. No Vercel settings were changed or deployment triggered during local repair.

Local validation uses already installed dependencies. A clean `npm ci` reproduction was deliberately not executed under the no-install/no-download instruction; a fresh hosted install still needs verification later.

API_INTERNAL_URL must point to a separately hosted, trusted HTTPS backend. Its current localhost fallback will not work on Vercel. Do not put Google server, MSG91, database, Redis, session or push private credentials into NEXT_PUBLIC_* variables. Configure private backend variables only on the backend host.

The current Express/Socket.IO API is designed as a long-running service with PostgreSQL/PostGIS and Redis. It is not a drop-in Vercel serverless deployment. Deploy/validate it separately or redesign realtime/worker hosting before launch. Production APP_ORIGIN/APP_ORIGINS, HTTPS cookies, origin checks and websocket routing must match the deployed sites.

## Known blockers

- Next.js migration is incomplete. backend/ remains the API source; frontend/ and Vite are retained for working-feature recovery and regression tests.
- Admin report and health summaries, an explicit unavailable notification status, and online driver location are implemented. Reverse geocoding for map pin pickup adjustment and push delivery are not implemented. Existing tests do not establish full Next.js end-to-end parity.
- Google authorization, approved tariffs, MSG91 template configuration, push delivery, Supabase/production database setup and payment infrastructure need validation.
- The five Ola vehicle PNGs are now included in the rider project's public assets at the user's request. Commercial redistribution rights have not been verified; replace them or secure rights before launch.
- No 5k/10k capacity claim is made. Security, physical-device, load/failover and backup-restore checks remain required.

No deployment, billing changes or live OTP/booking is needed to prepare this repository.
