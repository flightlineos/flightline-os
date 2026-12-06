# FlightLine OS : Step 4 (booking, check-in, weather hold, GHL outbox)

Merge `src/`, `tests/`, `supabase/` into the project. `src/lib/env.ts` REPLACES the Step 2 file
(adds `GHL_WEBHOOK_HOSTS`, `CRON_SECRET`). Requires Next.js 15.1+ (`after()`).

## Setup
1. SQL, in order: `schema.sql`, `schema.step3.sql` (the UPDATED one from the Step 3 zip), `schema.step4.sql`.
2. New env vars: `SUPABASE_SERVICE_ROLE_KEY` (dispatcher only), `CRON_SECRET` (16+ chars),
   optional `GHL_WEBHOOK_HOSTS` (space separated white-label hosts allowed as webhook targets).
3. Cron: call `GET /api/cron/outbox` every minute with `Authorization: Bearer $CRON_SECRET`.
4. As a school admin call `setWebhookUrl({ url })` with the GHL Inbound Webhook URL
   (`https://services.leadconnectorhq.com/hooks/...`).

## Tests (both ran locally)
- `npx tsx --test tests/step4.test.ts`   pure: input schemas, error mapping, webhook allowlist, retry policy
- `bash tests/run-sql-tests.sh schema.sql schema.step3.sql`   57 checks against a LOCAL throwaway Postgres 16

## Events (envelope: `{ id, event, idempotency_key, occurred_at, attempt, location_id, data }`)
| event | idempotency key | fired by |
|---|---|---|
| flight.booked | `flight.booked:{reservation_id}` | insert trigger |
| flight.updated | `flight.updated:{reservation_id}:{updated_at_ms}` | trigger, only for time/resource changes |
| flight.canceled | `flight.canceled:{reservation_id}` | trigger |
| flight.weather_warning | `flight.weather_warning:{reservation_id}:{flag}:{evaluatedAt}` | `trigger_weather_hold()` |
| flight.checked_in | `flight.checked_in:{reservation_id}` | `check_in_reservation()` |
| aircraft.grounded | `aircraft.grounded:{aircraft_id}:maintenance:{reservation_id}` or `:squawk:{squawk_id}` | `check_in_reservation()` |

`flight.checked_in` carries `data.checkin`: hobbs/tach start, end, delta, `billed_rate_cents`, `cfi_minutes`.
`aircraft.grounded` carries `data.affected_reservations` (future bookings, with student contact ids).
