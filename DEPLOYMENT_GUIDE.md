# FlightLine OS: pre-deployment review and integration guide

What is verified vs. not:
- **Verified here:** the SQL order below on a clean Postgres 16 (both with and without the dev seed, and re-run twice for idempotency); the merge script; all pure TS tests on the merged tree (45 pass); typecheck of the merged `src/` against stubs; 113/113 SQL checks (57 Steps 1–4 regression + 56 Step 6).
- **Not verified (no network here):** `npm install` with the versions in `package.json`, `next build`, a real Supabase project, real GHL iframe SSO, real camera/browser behavior. Section 5 gives you a script that settles the Storage question in about 10 seconds.

---

## 1. File merge and overwrite order

### 1.1 Create the project
```bash
npx create-next-app@latest flightline --ts --tailwind --app --src-dir --eslint --import-alias "@/*"
bash flightline-deploy/merge.sh /path/to/zips ./flightline      # zips = flightline-step2.zip ... flightline-step6.zip
cp flightline-deploy/package.json ./flightline/package.json      # or merge the dependency lists by hand (below)
cp flightline-deploy/.env.example ./flightline/.env.example
cp flightline-deploy/vercel.json  ./flightline/vercel.json
mkdir -p flightline/scripts && cp flightline-deploy/scripts/check-storage-sub.mjs flightline/scripts/
cd flightline && npm install && npm run typecheck && npm test
```
`merge.sh` unzips Step 2, 3, 4, 5, 6 **in that order**, later wins, and prints every overwritten file. Expected output is exactly this list (anything else means a stale copy):

| Overwritten file | Replaced by | Why |
|---|---|---|
| `src/lib/env.ts` | Step 4 | adds `GHL_WEBHOOK_HOSTS`, `CRON_SECRET` |
| `src/lib/flights/actions.ts` | Step 5, then Step 6 | Step 5: student `after()` weather; Step 6: shared helpers moved to `src/lib/actions/common.ts` |
| `next.config.mjs` | Step 6 | adds 6 MB Server Action body limit (photos) |
| `src/app/(app)/layout.tsx` | Step 6 | adds the nav bar |
| `src/lib/dispatch/{types,load}.ts` | Step 6 | aircraft meter readings for check-in |
| `src/components/dispatch/ReservationSheet.tsx` | Step 6 | adds the Check in button |
| `tests/run-sql-tests.sh` | Step 6 | now takes 4 args (see section 2.3) |

Also removed by the script: `tests/dispatch.render.test.tsx` (Step 5), superseded by Step 6's `tests/render.test.tsx`, which includes it.

Two things to know about what is **not** in the zips:
- `schema.sql` (Step 1) is the standalone file delivered earlier, not inside any zip. Keep it as `supabase/schema.sql`. Use the copy that includes the `is_for_hire` annual/100-hour fix.
- The Step 2 README mentions a `.env.example`, but it was never in the zip. The one in this folder is complete.

### 1.2 `package.json` dependencies
```json
"dependencies": {
  "@supabase/supabase-js": "^2.45.0", "crypto-js": "^4.2.0", "jose": "^5.9.0",
  "lucide-react": "^0.460.0", "next": "^15.1.0", "react": "^19.0.0", "react-dom": "^19.0.0",
  "server-only": "^0.0.1", "zod": "^3.25.0"
},
"devDependencies": {
  "@types/crypto-js": "^4.2.2", "@types/node": "^22.0.0", "@types/react": "^19.0.0", "@types/react-dom": "^19.0.0",
  "autoprefixer": "^10.4.20", "postcss": "^8.4.47", "tailwindcss": "^3.4.14", "tsx": "^4.19.0", "typescript": "^5.6.0"
}
```
- **Next must be 15.1+** (`after()` is used for outbox delivery and student weather flags). React 19 (async transitions in the check-in form).
- The ranges are my best choice and could not be installed here. If `npm run typecheck` flags a version-specific issue, report the first error to me. `zod` was tested at 3.25.x; `lucide-react` needs a version that has `TriangleAlert` and `ClipboardCheck`.
- `create-next-app` may install Tailwind 4. These classes are standard, but with Tailwind 3 set `content: ["./src/**/*.{ts,tsx}"]` (tone colors live in `.ts` files: `src/lib/dispatch/grid.ts`, `src/lib/weather/category.ts`). With Tailwind 4 add `@source "../lib";` to `globals.css`.
- `tsconfig.json` needs the `@/* -> ./src/*` alias (the create-next-app command above sets it).

### 1.3 After merging, delete one thing if it exists
`create-next-app` creates `src/app/page.tsx`. Step 6 adds `src/app/(app)/page.tsx` (role-based redirect for `/`). Delete the generated `src/app/page.tsx` or the build fails with a duplicate route.

---

## 2. SQL execution order (Supabase SQL Editor, as `postgres`)

Run each file in full, one at a time, in this order. All are idempotent; a re-run is safe.

| # | File | Needs | Does |
|---|---|---|---|
| 1 | `schema.sql` | nothing | tables, enums, tenant FKs, exclusion constraints, airworthiness triggers, base RLS |
| 2 | `flightline-step3/supabase/schema.step3.sql` | 1 | `magnetic_variation_deg`, `runway_headings int[]` + backfill/sync trigger. Use the **updated multi-runway** file from the Step 3 zip |
| 3 | `flightline-step4/supabase/schema.step4.sql` | 1, 2 | outbox helpers, triggers, `check_in_reservation`, weather-hold functions, `claim_webhook_outbox`, student guards |
| 4 | `flightline-step6/supabase/schema.step6.sql` | 1–3 (uses `fl_enqueue_event`) | private `squawk-photos` bucket, Storage RLS, `attach_squawk_photo`, `report_squawk`, `student_availability`, squawk/check-in/reservation RLS hardening |
| 5 | `flightline-step2/supabase/seed.dev.sql` | 1 | **DEV/STAGING ONLY**: sample location, people, aircraft. Skip in production: the first GHL admin to open the app auto-provisions the location and their admin row |

Steps 2 and 5 have no hidden ordering constraint: I ran both seed-before-Step-3 and seed-after-Step-6 and both gave the same result. Step 6 must come after Step 4. Do **not** run Step 6 before 4 (it will fail on `fl_enqueue_event`).

### 2.1 Verify after the last migration
```sql
-- every public table: RLS on AND forced
select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;          -- all true / true

select id, public, file_size_limit from storage.buckets where id = 'squawk-photos';   -- public = false, 5242880

select policyname, cmd from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname like 'squawk_photos%';   -- insert, select, delete

-- app roles must NOT be able to claim outbox rows or call internal helpers
select has_function_privilege('authenticated', 'public.claim_webhook_outbox(integer,text,uuid[])', 'execute');   -- false
select has_function_privilege('anon', 'public.check_in_reservation(uuid,numeric,numeric,integer,jsonb)', 'execute'); -- false
select has_function_privilege('authenticated', 'public.check_in_reservation(uuid,numeric,numeric,integer,jsonb)', 'execute'); -- true
```

### 2.2 First tenant (production)
No SQL. After deploy, a GHL **admin** opens the Custom Menu Link once; the app creates the `locations` row and their admin `people` row. Then add aircraft, airports (with `runway_headings` and `magnetic_variation_deg`), CFIs and students (`people` rows with `ghl_user_id` = the GHL user id; students also need their weather-minimums columns). There is no admin UI for these yet, so insert them in the SQL editor or the Table Editor.

### 2.3 Re-running the SQL tests (optional, local disposable Postgres only)
```bash
bash tests/run-sql-tests.sh schema.sql schema.step3.sql schema.step4.sql tests/step4.sql
```
(`tests/step4.sql` is in the merged `tests/`.) Never point it at a real project.

---

## 3. Environment variables (Vercel, all environments)

Copy `.env.example`. **Server-only**: none of these may ever be `NEXT_PUBLIC_*`.

| Var | Where it comes from | Notes |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Supabase → Project Settings → API | |
| `SUPABASE_JWT_SECRET` | Project Settings → API → JWT secret (see 4.1) | 32+ chars; signs 5-minute tenant tokens |
| `SUPABASE_SERVICE_ROLE_KEY` | same page | Only for the outbox dispatcher and the student weather helper |
| `GHL_SHARED_SECRET` | GHL custom menu link / app SSO setting | 8+ chars |
| `SESSION_SECRET` | `openssl rand -base64 48` | signs the session cookie |
| `CRON_SECRET` | `openssl rand -base64 24` | 16+ chars; Vercel Cron sends it automatically |
| `APP_URL` | your production https URL | |
| `GHL_FRAME_ANCESTORS` | only for white-label domains | space separated, with scheme |
| `GHL_WEBHOOK_HOSTS` | only for white-label webhook hosts | space separated |
| `GHL_REQUIRE_TIMESTAMP` | leave `false` until you've seen your payloads carry a timestamp | |
| `ENABLE_DEV_AUTH` | **false or unset in production** | also hard-disabled when `NODE_ENV=production` |

---

## 4. Security and GHL deployment checklist

### 4.1 `SUPABASE_JWT_SECRET`
- [ ] It is the value Supabase **verifies** with. Newer Supabase projects can use asymmetric signing keys; self-minted HS256 tokens only work while the project's **legacy JWT secret** is still active. In Project Settings → API → JWT keys, confirm the legacy secret is present and not revoked. If your project has revoked it, tell me: the tenant-token minting would need a different approach.
- [ ] Proof: `scripts/check-storage-sub.mjs` step 1 ("database accepts the minted JWT") passes. A 401/`JWSError` there means wrong or revoked secret.
- [ ] Not in git, not `NEXT_PUBLIC_`. If it ever leaks, rotate it in Supabase and in Vercel together. Tenant tokens are minted per request from the session, so users are not signed out; `SESSION_SECRET` is a separate secret.
- [ ] `grep -rn "SERVICE_ROLE" src` matches only `src/lib/supabase/service.ts` and a comment in `src/lib/env.ts`; `grep -rln "createServiceClient" src` lists only `service.ts`, `src/lib/outbox/deliver.ts` and `src/lib/weather/system.ts`. Nothing else may use it. (If you applied the Storage fallback in 4.4, `src/lib/squawks/actions.ts` is a fourth, intentional match.)

### 4.2 `GHL_SHARED_SECRET` and SSO
- [ ] The value in Vercel is **identical** to the secret configured on the GHL side for the custom page (wording and location in GHL's settings vary by version; paste it exactly, no quotes or trailing spaces).
- [ ] Add the Custom Menu Link in a **sub-account** pointing to `https://<APP_URL>/connect?next=/` (or `/dispatch`), set to open in the iframe.
- [ ] Open it as a GHL admin: you land on `/dispatch` (or `/whoami` if you used that path). The first admin auto-provisions the location. Failure modes: stuck on `/connect` = secret mismatch or the origin isn't allowed (add it to `GHL_FRAME_ANCESTORS`); loops = third-party cookies blocked (the cookie is `Partitioned`; test in current Chrome and Safari).
- [ ] DevTools → Application → Cookies: `__Host-fl_session` with `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned`.
- [ ] Response headers: `Content-Security-Policy: frame-ancestors 'self' https://*.gohighlevel.com https://*.leadconnectorhq.com ...` and **no** `X-Frame-Options`.
- [ ] `curl -i https://<APP_URL>/api/dev/login?role=admin` returns **404**.
- [ ] Open the app in a second sub-account (as an agency user) and confirm data switches location, not just the page.
- [ ] Roles: a student user lands on `/my-flights`; staff on `/dispatch`. Test with two students: neither sees the other's flights, squawks or check-ins.

### 4.3 Outbox delivery and the `/api/cron/outbox` scheduler
- [ ] `CRON_SECRET` set, then redeploy. Without it the route returns 401 for everyone (cron disabled by design).
- [ ] `vercel.json` (provided) schedules `* * * * *`. **Vercel Hobby only allows daily cron jobs**; a 1-minute schedule needs Pro. If you can't use Pro, hit the route every minute from any scheduler with `Authorization: Bearer $CRON_SECRET`. For example Supabase `pg_cron` + `pg_net` (note: the secret is then stored in the job definition), cron-job.org, or a tiny worker.
- [ ] Without token: `curl -i https://<APP_URL>/api/cron/outbox` → **401**. With token: `curl -H "Authorization: Bearer $CRON_SECRET" https://<APP_URL>/api/cron/outbox` → `{"ok":true,"claimed":0,"sent":0,"retry":0,"failed":0}`.
- [ ] As a school **admin**, open `/dispatch`: a yellow banner appears until a webhook URL is saved. Paste the GHL Inbound Webhook URL (`https://services.leadconnectorhq.com/hooks/...`; the allowlist rejects other hosts unless in `GHL_WEBHOOK_HOSTS`).
- [ ] Book a flight, then in SQL: `select event_type, status, attempts, last_error from webhook_outbox order by created_at desc limit 5;` → `sent` within seconds (post-response delivery), and the GHL workflow run appears. If `pending`/`retry`, the cron is the safety net: wait one minute.
- [ ] Healthy steady state: `select status, count(*) from webhook_outbox group by 1;` has no growing `pending`/`failed`. Failed rows (8 attempts) can be retried by an admin via `retryFailedEvents`.
- [ ] Trigger Weather Hold on a flight → a `flight.weather_warning` event; Check in → `flight.checked_in` (with Hobbs/Tach and billed rate).

### 4.4 Does Storage accept our non-UUID `sub`? (decides tenant client vs. service fallback)
Run this against **staging**, from the project root:
```bash
SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_JWT_SECRET=... CHECK_LOCATION_ID=<a real ghl_location_id with an aircraft> \
node scripts/check-storage-sub.mjs
```
It uses only the anon key and a minted token with `sub = "storage_check_user_123"` (not a UUID), exactly like the app. It checks: (1) token accepted, (2) `report_squawk` works, **(3) Storage upload with a non-UUID `sub`**, (4) attach, (5) signed URL, (6) signed URL serves the image, (7) bucket not public, (8) another tenant cannot sign the photo, (9) cleanup. It leaves one resolved squawk marked `[storage-check]`.
- **All PASS** → nothing to change; uploads use the tenant client.
- **Only check 3 fails** (an error mentioning owner or uuid) → apply the fallback below.
- **Check 1 fails** → JWT secret problem (4.1). **Check 2 fails** → run `schema.step6.sql`. **Check 7 fails** → the bucket is public: re-run `schema.step6.sql`.

I tested the script's logic against a mock server, not against Supabase.

**Fallback (only if check 3 fails).** Keep the same access rule, enforced in the action, and upload with the service client. In `src/lib/squawks/actions.ts`, replace the `supabase.storage...upload(...)` block with:
```ts
import { createServiceClient } from "@/lib/supabase/service";
// ...
const ok = await supabase.rpc("fl_squawk_photo_access", { p_name: path, p_write: true }); // same rule as the Storage policy, run as the user
if (ok.error || ok.data !== true) return fail("PHOTO_REFUSED", "That photo couldn't be added. A squawk allows 5 photos, added by staff or by the pilot who reported it.");
const up = await createServiceClient().storage.from(SQUAWK_BUCKET).upload(path, bytes, { contentType: kind.mime, upsert: false, cacheControl: "3600" });
if (up.error) return fail("PHOTO_REFUSED", "That photo couldn't be uploaded. Please try again.");
```
`path` is already built server-side from the session's `locationId`, and `attach_squawk_photo()` re-checks tenant, ownership, the 2-hour window and the object's existence. Signed-URL reads (`createSignedUrls`) may hit the same `sub` issue; if check 5 fails, sign with the service client **only after** reading `photo_paths` through the tenant client (as `src/lib/squawks/load.ts` already does, so tenant isolation is still decided by RLS). I haven't run this fallback.

### 4.5 Final go-live smoke test (15 minutes, staging)
- [ ] **Admin:** open `/dispatch` in GHL; weather bar loads; create a reservation from an empty slot; it appears with a color.
- [ ] **Student A (solo):** book a solo flight on `/my-flights`; within about a minute the grid shows a green/yellow/red/gray flag. At start time, check in with Hobbs/Tach and one grounding squawk with a photo: aircraft shows grounded, the photo appears on `/squawks`.
- [ ] **Student B:** cannot see A's flights, squawk or photo (try the signed URL from A's photo: it expires in 5 minutes and is tenant-bound).
- [ ] **Overlap:** double-book an aircraft; the second attempt shows a friendly conflict message.
- [ ] **Phone (iOS Safari + Android Chrome):** `/flight-line` check-in, photo from camera and from gallery, 48 px targets, no horizontal scroll.
- [ ] **Weather:** trigger and release a hold; confirm the GHL workflow fires once.
- [ ] **Failure drill:** try saving a non-GHL webhook URL (rejected by the allowlist); point the saved URL at a GHL workflow you've disabled and confirm rows show `last_error` and retry with backoff rather than crashing the app.

---

## 5. Known limits (carried over, so nothing is a surprise)
- Solo check-in opens at the start time in the UI only; the database doesn't time-gate it.
- A student photo upload that succeeds but can't attach leaves a private orphan object; add a periodic sweep if it matters.
- Resolving a squawk does not return a grounded aircraft to service; maintenance owns that.
- No admin screens yet for aircraft/airports/people (use the Table Editor).
- Weather uses AWC data only; no data never shows green (gray), and stale cache is served up to 60 minutes if the FAA is unreachable.
- Everything in "Not verified" at the top of this guide.
