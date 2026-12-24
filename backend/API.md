# Endpoint contract
All paths below prefixed /api/v1. POST/PATCH/PUT/DELETE with X-Cab-Request: 1.
Errors: 400 validation, 401 session/OTP, 403 permission/CSRF, 404 missing, 409 conflict/expired quote, 422 unserviceable, 429 rate limit, 502 provider failure, 503 missing config. JSON error property. IDs UUIDs. Empty POST bodies may be {}.

| Method | Path | Role | Body / behavior |
|---|---|---|---|
| POST | /auth/otp/request | guest | phone +91..., channel sms or whatsapp; returns challengeId |
| POST | /auth/otp/verify | guest | challengeId, six-digit code; sets session |
| POST | /auth/logout | authenticated | revokes cookie session |
| GET | /me | authenticated | user profile |
| PATCH | /me | authenticated | name, email string or null |
| GET | /me/addresses | customer | saved addresses |
| POST | /me/addresses | customer | label, address, lat, lng |
| DELETE | /me/addresses/:id | customer | remove own address |
| GET | /support | authenticated | own tickets |
| POST | /support | authenticated | subject, message |
| GET | /categories | guest | active priced vehicle types |
| POST | /places/autocomplete | guest | input, sessionToken UUID |
| POST | /places/details | guest | placeId, sessionToken UUID |
| POST | /quotes | guest | pickup and dropoff each {lat,lng,address,placeId?}; server sets guest cookie and returns route + quote options with components, tariffVersion, expiresAt |
| POST | /rides | customer | quoteId; preserves guest cookie; idempotent for same used quote and owner |
| GET | /rides | customer | own trips |
| GET | /rides/:id | authorized participant/admin | trip details |
| GET | /rides/:id/events | authorized participant/admin | status timeline |
| GET | /rides/:id/location | authorized participant/admin | latest driver GPS, or null |
| POST | /rides/:id/cancel | customer | reason |
| POST | /rides/:id/rating | customer | stars 1–5, feedback |
| GET | /admin/rides | admin | status optional, pagination |
| POST | /admin/rides/:id/accept | admin | pending → accepted |
| POST | /admin/rides/:id/reject | admin | reason, pending/accepted → rejected |
| POST | /admin/rides/:id/cancel | admin | reason, before start |
| POST | /admin/rides/:id/assign | admin | driverId (driver user UUID); accepted → assigned |
| GET | /admin/categories | admin | categories including disabled prices |
| PUT | /admin/tariffs/:id | admin | category UUID in path; basePaise, perKmPaise, perMinutePaise, minimumPaise, bookingFeePaise, enabled |
| POST | /admin/vehicles | admin | categoryId, registration, model |
| GET | /admin/vehicles | admin | vehicle list |
| PATCH | /admin/vehicles/:id | admin | active boolean; rejects changes during active ride |
| POST | /admin/drivers | admin | phone, name, vehicleId, verified |
| GET | /admin/drivers | admin | driver list |
| PATCH | /admin/drivers/:id | admin | verified, vehicleId; resets availability |
| GET | /admin/customers | admin | customer list |
| GET | /admin/analytics | admin | status counts and completed estimated fares (not revenue) |
| GET | /admin/audit | admin | audit trail |
| GET | /admin/support | admin | support tickets |
| POST | /admin/support/:id/resolve | admin | resolves ticket |
| GET | /driver/profile | driver | current verified/availability/vehicle assignment fields |
| PATCH | /driver/availability | driver | available boolean; verified driver only |
| GET | /driver/rides | driver | assigned trips |
| POST | /driver/rides/:id/accept | driver | assigned → driver_accepted |
| POST | /driver/rides/:id/reject | driver | assigned → accepted or expired |
| POST | /driver/rides/:id/arrive | driver | driver_accepted → arrived |
| POST | /driver/rides/:id/start | driver | arrived → in_progress |
| POST | /driver/rides/:id/complete | driver | in_progress → completed |
| POST | /driver/rides/:id/location | driver | lat, lng, accuracy, optional heading, seq (integer), clientTs (capture timestamp ms), sessionId (UUID); rejects stale/inaccurate/out-of-order data |

Public health endpoints: GET /health/live and GET /health/ready. Meta webhook challenge and signed receipt: GET/POST /webhooks/meta. Socket.IO watch_ride takes {rideId} and ack; ride_update returns {rideId,status,location}; unwatch_ride stops stream.

## Data relationships

users ↔ sessions, addresses, support tickets; drivers reference users and vehicles; vehicles reference categories; tariffs reference categories; quotes reference categories; rides reference quote, customer, driver, vehicle; ride_events and ratings reference rides. Service zones contain geographic multipolygons with GiST index. Redis holds rate counters and short-lived latest GPS.

## Suggested manual acceptance checks before deployment

1. Configure a valid service zone and approved test tariff; guest can quote inside zone; reject outside.
2. Verify OTP; invalid or replayed code rejected; session cookie set. Quote cookie survives login. Cross-origin requests rejected.
3. Create ride twice with same quote; only one ride. Expired quote rejected. Another customer cannot use the guest quote without its cookie or see another ride.
4. Admin accepts before deadline and assigns a verified matching driver. Simultaneous allocation to same driver/vehicle fails. Driver rejects and admin reassigns. Expired pending/accepted rides no longer assignable.
5. Driver accepts/arrives/starts; GPS updates only for own assignment; customer receives authorized stream; another customer denied. Stop GPS and observe expiry. Complete ride, rating once.
6. Verify signed webhook, test forged signature, malformed bodies, injection-shaped payloads, unauthorized role changes, deleted session. Confirm database/Redis ports are inaccessible externally.
7. Check provider credentials and network failures, 429s, health status, backup/restore, and load at expected driver count.
