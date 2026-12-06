#!/usr/bin/env node
// Answers ONE question against your real Supabase project: does Storage accept our self-minted tenant JWT,
// whose `sub` is a GHL user id (NOT a UUID)? Uses ONLY the anon key + a minted JWT (no service-role key),
// exactly like the app. Leaves one resolved squawk titled "[storage-check]" behind (squawks cannot be deleted).
//
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_JWT_SECRET=... CHECK_LOCATION_ID=<your ghl_location_id> \
//   node scripts/check-storage-sub.mjs
//
// Use STAGING first. CHECK_LOCATION_ID must be a location that already has at least one aircraft.
import { createHmac } from "node:crypto";

const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWT_SECRET, CHECK_LOCATION_ID } = process.env;
for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JWT_SECRET, CHECK_LOCATION_ID })) {
  if (!v) { console.error(`Missing ${k}`); process.exit(2); }
}
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function mint(role, sub) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ role: "authenticated", aud: "authenticated", sub, ghl_location_id: CHECK_LOCATION_ID, app_role: role, iat: now, exp: now + 300 });
  return `${head}.${body}.${createHmac("sha256", SUPABASE_JWT_SECRET).update(`${head}.${body}`).digest("base64url")}`;
}
const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  <- " + detail}`); return ok; };
const hdr = (jwt, extra = {}) => ({ apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${jwt}`, ...extra });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const staff = mint("dispatcher", "storage_check_user_123"); // deliberately not a UUID
const admin = mint("admin", "storage_check_admin_456");
const txt = async (r) => { try { return (await r.text()).slice(0, 300); } catch { return ""; } };

// 1. does PostgREST accept the token, and is there an aircraft to hang a squawk on?
let r = await fetch(`${SUPABASE_URL}/rest/v1/aircraft?select=id&ghl_location_id=eq.${encodeURIComponent(CHECK_LOCATION_ID)}&limit=1`, { headers: hdr(staff) });
const ac = r.ok ? await r.json() : [];
if (!check("1. database accepts the minted JWT (HS256 secret is valid)", r.ok, `${r.status} ${await txt(r)}. Check SUPABASE_JWT_SECRET / legacy JWT secret`)) process.exit(1);
if (!check("   location has an aircraft", ac.length > 0, "add an aircraft or pick another CHECK_LOCATION_ID")) process.exit(1);

// 2. create a squawk through the same function the app uses
r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/report_squawk`, { method: "POST", headers: hdr(staff, { "Content-Type": "application/json" }),
  body: JSON.stringify({ p_aircraft_id: ac[0].id, p_description: "[storage-check] safe to ignore", p_severity: "minor" }) });
const sq = r.ok ? (await r.json()).squawk_id : null;
if (!check("2. report_squawk() works (schema.step6.sql applied)", !!sq, `${r.status} ${await txt(r)}`)) process.exit(1);

// 3. THE QUESTION: upload with a non-UUID sub
const path = `${CHECK_LOCATION_ID}/${sq}/storagecheck1.png`;
r = await fetch(`${SUPABASE_URL}/storage/v1/object/squawk-photos/${path}`, { method: "POST", headers: hdr(staff, { "Content-Type": "image/png", "x-upsert": "false" }), body: PNG });
const uploaded = check("3. Storage accepts upload with non-UUID `sub`  (decides tenant-client vs service-client fallback)", r.ok, `${r.status} ${await txt(r)}`);

if (uploaded) {
  r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/attach_squawk_photo`, { method: "POST", headers: hdr(staff, { "Content-Type": "application/json" }), body: JSON.stringify({ p_squawk_id: sq, p_path: path }) });
  check("4. attach_squawk_photo() records the path", r.ok, `${r.status} ${await txt(r)}`);

  r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/squawk-photos/${path}`, { method: "POST", headers: hdr(staff, { "Content-Type": "application/json" }), body: JSON.stringify({ expiresIn: 60 }) });
  const sign = r.ok ? (await r.json()).signedURL : null;
  check("5. signed URL can be created (Storage SELECT policy works)", !!sign, `${r.status} ${await txt(r)}`);
  if (sign) {
    const img = await fetch(`${SUPABASE_URL}/storage/v1${sign}`);
    check("6. signed URL serves the image", img.ok && (img.headers.get("content-type") ?? "").startsWith("image/"), `${img.status}`);
  }
  const pub = await fetch(`${SUPABASE_URL}/storage/v1/object/public/squawk-photos/${path}`);
  check("7. bucket is NOT public (public URL refused)", !pub.ok, `public URL returned ${pub.status}: bucket is public! Re-run schema.step6.sql`);

  // other-tenant check: same user id, different tenant claim must not be able to read it
  const other = (() => { const n = Math.floor(Date.now() / 1000), h = b64({ alg: "HS256", typ: "JWT" }), p = b64({ role: "authenticated", aud: "authenticated", sub: "intruder_1", ghl_location_id: CHECK_LOCATION_ID + "_other", app_role: "admin", iat: n, exp: n + 300 }); return `${h}.${p}.${createHmac("sha256", SUPABASE_JWT_SECRET).update(`${h}.${p}`).digest("base64url")}`; })();
  r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/squawk-photos/${path}`, { method: "POST", headers: hdr(other, { "Content-Type": "application/json" }), body: JSON.stringify({ expiresIn: 60 }) });
  check("8. another tenant cannot sign this photo", !r.ok, `got ${r.status}: cross-tenant read allowed!`);

  // cleanup (admin only may delete)
  r = await fetch(`${SUPABASE_URL}/storage/v1/object/squawk-photos`, { method: "DELETE", headers: hdr(admin, { "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: [path] }) });
  check("9. cleanup: admin deleted the test photo", r.ok, `${r.status} ${await txt(r)}`);
}
r = await fetch(`${SUPABASE_URL}/rest/v1/squawks?id=eq.${sq}`, { method: "PATCH", headers: hdr(admin, { "Content-Type": "application/json", Prefer: "return=minimal" }), body: JSON.stringify({ status: "resolved", resolved_at: new Date().toISOString() }) });
check("   cleanup: test squawk marked resolved", r.ok, `${r.status}`);

const failed = results.filter((x) => !x).length;
console.log(failed === 0
  ? "\nALL PASS: Storage accepts the non-UUID sub. Keep the tenant-client upload (no change needed)."
  : uploaded ? "\nSome checks failed. Read the FAIL lines above."
             : "\nUpload (3) failed: use the service-client fallback described in DEPLOYMENT_GUIDE.md section 5.");
process.exit(failed ? 1 : 0);
