# FlightLine OS — Step 5: Dispatch grid

Overlay on Steps 2–4 (copy `src/` over your project; this step **replaces** `src/lib/flights/actions.ts` from Step 4).

## What's here
- `/dispatch` (staff only; students see a notice). Aircraft columns then CFI columns, 06:00–22:00 school-local, DST-safe. Tap an empty slot to prefill a new reservation; tap a block for details.
- Weather bar (METAR/TAF per airport) streams in via Suspense, 5-min cache from Step 3.
- Block colors: green / yellow / red / gray (`no_data`, never evaluated, or `partial` with no problem found). Ground/sim = neutral, checked-in = muted.
  **Deviation:** `partial` + yellow/red keeps its color with a dashed border so a known problem is never hidden behind gray.
- New/Edit modal (zod-validated with the same schemas as the server; server field errors shown). Edit locks type and student.
- Sheet: **Trigger Weather Hold** (confirm step; notifies via GHL, does not cancel), **Release Weather Hold**, Edit, Cancel flight.
- Webhook banner when no GHL URL is set (admins get an inline form → `setWebhookUrl`).
- Refresh: `router.refresh()` every 60 s and on tab focus; weather re-evaluation every 5 min (`refreshWeatherFlags`, Step 3).

## Student bookings get an immediate flag (`after()`)
Students can't write weather columns (DB guard). `bookFlight`/`updateFlight` for a student now schedule `evaluateReservationAsSystem(locationId, reservationId)` with `after()`. It uses the service-role client (`src/lib/weather/system.ts`), is limited to one reservation in the session's tenant, writes only weather columns, filters by location explicitly and never throws. Staff bookings evaluate synchronously with the tenant client. Staff see the flag on the next 60 s poll.

## Setup
- Tailwind `content` must include `./src/**/*.{ts,tsx}` (tone classes live in `src/lib/dispatch/grid.ts` and `src/lib/weather/category.ts`).
- `AutoRefresh` needs Step 3's `src/lib/weather/actions.ts`. Requires Next 15.1+ (`after`).
- No new env vars or SQL.

## Tests
`npx tsx --test tests/dispatch.test.ts` (9 pure tests). `tests/dispatch.render.test.tsx` is a server-render smoke test; it needs stubs for `lucide-react`, `next/*` and the actions modules (see its imports), so treat it as a template.

## Verified vs not
Verified: pure logic tests, typecheck (against `any` stubs for react/next/lucide) and server-render smoke tests. **Not run:** a real `next build`, a browser, or touch/layout behavior — please run `npm install && npx tsc --noEmit && npm run dev` and try the grid at phone and desktop widths.

## Not in this step
Check-in button/flow and squawk photo upload (Step 6).
