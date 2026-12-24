# Mileway redesign progress

## Completed locally

- Audited Next rider, driver and admin apps, shared UI, Express routes, migrations, and browser notification code.
- Added `backend/db/003_query_indexes.sql` for rider/driver history, events, addresses and support queries; applied it to the hosted database and verified the indexes and query plans.
- Added `backend/db/004_push_subscriptions.sql`, authenticated subscription route, VAPID configuration response, service-worker notification handlers, and ride-status push attempts.
- Applied `004_push_subscriptions.sql` to the hosted database and verified the table and migration history through `004`.
- Ran bounded read-only `EXPLAIN ANALYZE` checks. Target reads returned zero rows, so timings are not representative of live workload and do not count as a load benchmark.
- Root tests: 63 passed. Backend driver test: 1 passed. TypeScript check passed. Next builds passed before the final push-route adjustment; rerun before release.

## Push deployment requirements

Run migrations with the migration role. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` privately on the backend service. The subject should be a monitored `mailto:` contact. Never use `NEXT_PUBLIC_` for the private key. Redeploy, confirm `/api/v1/notifications/config` reports enabled, sign in as a test rider, subscribe from an HTTPS browser, and trigger a test ride status change with consent. Check delivery without printing subscription keys.

Push send attempts currently run after ride transitions in the API process. A persistent outbox and worker are required before treating delivery as reliable at scale. Browser permission and platform support can still prevent delivery.

## Remaining

- Benchmark and tune query indexes against representative data in staging or after real ride/support workload exists; current execution checks found no matching rows.
- Add push delivery logging, retry queue, subscription removal UI, and browser/device integration tests.
- Implement design system, generate and optimize section-specific original photographs, navigation, booking, fare, storytelling, safety, FAQ, footer and SEO in the requested phase order.
- Review seven requested viewport widths, accessibility, performance, and live rider/driver/admin flow.

## Existing unrelated working tree changes

`backend/compose.yaml`, `backend/src/routes/account.js`, `tests/service-area.test.js`, and `docs/public/RENDER-DEMO.md` predated this work and were preserved.
