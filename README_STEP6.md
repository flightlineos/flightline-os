# FlightLine OS — Step 6: check-in, squawks + photos, My Flights

Overlay on Steps 2–5. Copy this folder's files over your project. Replaced files: `src/lib/flights/actions.ts`,
`src/lib/dispatch/{types,load}.ts`, `src/components/dispatch/ReservationSheet.tsx`, `src/app/(app)/layout.tsx`, `next.config.mjs`.

## 1. Database (run after schema.sql, step3, step4)
`supabase/schema.step6.sql` (idempotent, SQL editor as `postgres`):
- **Private bucket `squawk-photos`** (5 MB cap, JPEG/PNG/WebP). Keys are `{ghl_location_id}/{squawk_id}/{filename}`.
- **Storage RLS** (via `fl_squawk_photo_access`, a SECURITY DEFINER check that reads tenant/role/user only from the JWT):
  - INSERT: staff on any squawk in their tenant; a **student only on a squawk they reported, within 2 h** (their solo check-in). Max 5 objects per squawk. Key shape is enforced (3 segments, safe name, image extension).
  - SELECT (needed for signed URLs): staff in tenant; student only their own squawks.
  - DELETE: admin/dispatcher in their own tenant prefix. No UPDATE policy, so no overwrite or rename.
- `attach_squawk_photo()`, `report_squawk()` (staff; a grounding squawk grounds the aircraft and queues `aircraft.grounded`), `student_availability()`.
- **Hardening found while building this:** before, any student could read/insert/delete every squawk and read every check-in and reservation in the school. Now: squawks and check-ins have no direct inserts (functions only); students see only their own squawks, check-ins and reservations; only admin/dispatcher resolve squawks. Student booking sees what is busy through `student_availability()`, which returns resources and times, never other students.

## 2. App
- **Staff:** the reservation drawer on `/dispatch` has a **Check in** button (booked flights). `/flight-line` is a phone-first list of today's flights with large Check in buttons. `/squawks` lists squawks with photos (signed URLs, 5-minute TTL), reports new ones, and lets admin/dispatcher mark them resolved.
- **Students:** `/my-flights` shows upcoming flights with their weather flag, books a slot (busy aircraft/instructors are greyed out), cancels, and checks in **their own solo flights** (the database enforces solo-only and own-only). `/` redirects by role. A small nav bar is added to the app layout.
- **Photos:** the browser downsizes to a ≤1600 px JPEG (this also strips EXIF/GPS), then sends one photo per Server Action call. The server re-checks size and magic bytes, generates the object key itself, uploads with the **tenant client** (never the service role), then records the path through `attach_squawk_photo()`. `next.config.mjs` raises the Server Action body limit to 6 MB.
- Check-in order: the flight is checked in first (one atomic database call, squawks included), then photos upload. If a photo fails the check-in stays saved and the screen offers Retry.

## 3. Tests
- SQL: `bash tests/run-sql-tests.sh schema.sql schema.step3.sql schema.step4.sql ../flightline-step4/tests/step4.sql` (disposable local Postgres 16 with a Supabase shim incl. a stub `storage.objects` with RLS). Runs the Step 4 suite again with Step 6 applied (**57/57**) plus `tests/step6.sql` (**56/56**: storage policies, cross-tenant, cross-student, photo cap, 2 h window, attach, report_squawk, new RLS).
- TS: `npx tsx --test tests/step6.test.ts` (8) and `tests/render.test.tsx` (13, includes the Step 5 render tests; needs stubs for `lucide-react`, `next/*` and the actions modules).
- Typecheck passes against `any` stubs for react/next/supabase.

## 4. Not verified, please check on staging
1. **Storage with a non-UUID `sub`.** Our JWT `sub` is the GHL user id. The real Storage service must accept it when writing `owner_id`. If an upload fails with an owner/uuid error, switch `uploadSquawkPhoto` to upload with the service client **after** calling `select fl_squawk_photo_access(path, true)` as the user (same rule, enforced in the action).
2. Real browser camera/gallery flow on iOS Safari and Android Chrome, and `next build`.
3. If your project already has a root `app/page.tsx`, delete one of the two `/` pages.

## 5. Known limits
- Solo check-in opens at the start time in the UI only; the database does not time-gate it.
- A student upload that succeeds but fails to attach leaves an orphan object (students cannot delete). Harmless and private; a periodic sweep can remove objects not in any `photo_paths`.
- Resolving a squawk does not un-ground the aircraft; return-to-service belongs to maintenance.
