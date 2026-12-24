# Vercel preparation

This repository contains a partially migrated website, not a launch-ready deployment.

## Frontend projects

Create separate Vercel projects later, using the Next.js preset:

| Project | Root directory | Build command |
| --- | --- | --- |
| Rider | apps/rider-web | npm run build |
| Driver | apps/driver-web | npm run build |
| Admin | apps/admin-web | npm run build |

Install with the committed root npm workspace lockfile. Shared source is in packages/ui; ensure files outside each project's root are included in the build. Do not use the repository-root build command for a Next.js deployment: it currently builds the retained Vite frontend.

API_INTERNAL_URL must point to a separately hosted, trusted HTTPS backend. Its current localhost fallback will not work on Vercel. Do not put Google server, MSG91, database, Redis, session or push private credentials into NEXT_PUBLIC_* variables. Configure private backend variables only on the backend host.

The current Express/Socket.IO API is designed as a long-running service with PostgreSQL/PostGIS and Redis. It is not a drop-in Vercel serverless deployment. Deploy/validate it separately or redesign realtime/worker hosting before launch. Production APP_ORIGIN/APP_ORIGINS, HTTPS cookies, origin checks and websocket routing must match the deployed sites.

## Known blockers

- Next.js migration is incomplete. backend/ remains the API source; frontend/ and Vite are retained for working-feature recovery and regression tests.
- Some new UI controls call missing health/report/notification/reverse-geocoding/online-location endpoints. Existing tests do not establish full Next.js end-to-end parity.
- Google authorization, approved tariffs, MSG91 template configuration, push delivery, Supabase/production database setup and payment infrastructure need validation.
- Vehicle PNGs from Ola are deliberately excluded from public source pending rights clearance or owned replacements. Vehicle images will be missing from a clean checkout until that is resolved.
- No 5k/10k capacity claim is made. Security, physical-device, load/failover and backup-restore checks remain required.

No deployment, billing changes or live OTP/booking is needed to prepare this repository.
