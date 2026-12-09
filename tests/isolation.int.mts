/**
 * Cross-school isolation check against the real database (needs .env.local):
 *   set -a; source .env.local; set +a; npm run test:isolation
 * Builds two throwaway schools, then proves school A can't read or change school B's data through
 * the database's row-level security or through any of the app's loaders. Cleans up after itself.
 */
import assert from "node:assert/strict";
import { createOrganizationClient, createTeamMember } from "../src/lib/saas/store";
import { hashPassword } from "../src/lib/auth/password";
import { createServiceClient } from "../src/lib/supabase/service";
import { createClientForClaims } from "../src/lib/supabase/claims";
import { loadDispatchData } from "../src/lib/dispatch/load";
import { loadSquawks } from "../src/lib/squawks/load";
import { loadMaintenanceData } from "../src/lib/maintenance/load";
import { loadMyFlights } from "../src/lib/student/load";
import { loadBillingOverview, loadMyAccount, loadReceipt, loadStudentAccount } from "../src/lib/billing/load";

const svc = createServiceClient();
const TENANT_TABLES = ["locations", "people", "aircraft", "reservations", "checkins", "squawks", "ledger_entries", "webhook_outbox"];
const run = Date.now().toString(36);

type School = { orgId: string; T: string; marker: string; studentPersonId: string; studentUserId: string; reservationId: string; aircraftId: string };

async function makeSchool(label: string): Promise<School> {
  const marker = `ISO${label}${run}`.toUpperCase();
  const org = await createOrganizationClient({ name: `ZZ Iso ${label} ${run}`, homeIcao: "KLSE", timezone: "America/Chicago", planTier: "starter", subscriptionStatus: "active", contactEmail: `zz-iso-${label}@example.test` });
  const base = { organizationId: org.id, phoneE164: "", smsEnabled: false, calendarInvitesEnabled: false, certificateNumber: "", medicalExpiresAt: "", passwordHash: await hashPassword("IsoPass-12345"), mustChangePassword: false };
  await createTeamMember({ ...base, fullName: `${marker} Admin`, email: `zz-iso-${label}-admin-${run}@example.test`, role: "admin", username: `zzisoadm${label}${run}`.toLowerCase() });
  await createTeamMember({ ...base, fullName: `${marker} Cfi`, email: `zz-iso-${label}-cfi-${run}@example.test`, role: "cfi", username: `zzisocfi${label}${run}`.toLowerCase() });
  await createTeamMember({ ...base, fullName: `${marker} Student`, email: `zz-iso-${label}-stu-${run}@example.test`, role: "student", username: `zzisostu${label}${run}`.toLowerCase() });
  const T = org.tenantKey;
  const people = (await svc.from("people").select("id, full_name, ghl_user_id").eq("ghl_location_id", T)).data ?? [];
  const person = (suffix: string) => people.find((p) => p.full_name === `${marker} ${suffix}`)!;
  const ac = await svc.from("aircraft").insert({ ghl_location_id: T, tail_number: `N${marker.slice(-5)}`, make_model: marker, current_hobbs: 100, current_tach: 80, hourly_rate_cents: 15000 }).select("id").single();
  assert.ifError(ac.error);
  const start = new Date(Date.now() - 30 * 60e3);
  const r = await svc.from("reservations").insert({ ghl_location_id: T, student_id: person("Student").id, cfi_id: person("Cfi").id, aircraft_id: ac.data!.id, flight_type: "dual", status: "booked", start_time: start.toISOString(), end_time: new Date(start.getTime() + 90 * 60e3).toISOString(), estimated_tach_hours: 1.2, notes: marker }).select("id").single();
  assert.ifError(r.error);
  const admin = await createClientForClaims({ userId: person("Admin").ghl_user_id, locationId: T, appRole: "admin" });
  const ci = await admin.rpc("check_in_reservation", { p_reservation_id: r.data!.id, p_hobbs_end: 101.3, p_tach_end: 81, p_cfi_minutes: null, p_squawks: [{ description: `${marker} squawk`, severity: "minor" }] });
  assert.ifError(ci.error);
  return { orgId: org.id, T, marker, studentPersonId: person("Student").id, studentUserId: person("Student").ghl_user_id, reservationId: r.data!.id, aircraftId: ac.data!.id };
}

async function cleanup() {
  const { data: orgs } = await svc.from("organizations").select("id, tenant_key").like("name", "ZZ Iso %");
  for (const o of orgs ?? []) {
    for (const t of ["ledger_entries", "squawks", "checkins", "webhook_outbox", "reservations", "aircraft", "people", "weather_cache", "airports", "flight_checkins"]) await svc.from(t).delete().eq("ghl_location_id", o.tenant_key);
    await svc.from("locations").delete().eq("ghl_location_id", o.tenant_key);
    const { data: mem } = await svc.from("organization_members").select("profile_id").eq("organization_id", o.id);
    await svc.from("organization_members").delete().eq("organization_id", o.id);
    const ids = (mem ?? []).map((m) => m.profile_id);
    if (ids.length) await svc.from("profiles").delete().in("id", ids);
    await svc.from("organizations").delete().eq("id", o.id);
  }
}

let failures = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  ✔ ${name}`);
  } catch (e) {
    failures++;
    console.log(`  ✖ ${name}\n    ${e instanceof Error ? e.message.replace(/\s+/g, " ").slice(0, 300) : e}`);
  }
}
const leaks = (value: unknown, b: School) => {
  const s = JSON.stringify(value);
  return [b.marker, b.T, b.reservationId, b.aircraftId, b.studentPersonId].filter((x) => s.includes(x));
};

try {
  await cleanup();
  const [A, B] = [await makeSchool("A"), await makeSchool("B")];
  console.log("Two schools created; checking school A can't see school B");

  for (const role of ["admin", "dispatcher", "cfi", "student"]) {
    const db = await createClientForClaims({ userId: role === "student" ? A.studentUserId : `iso-${role}`, locationId: A.T, appRole: role });
    await check(`database (${role}): every tenant table hides school B`, async () => {
      for (const t of TENANT_TABLES) {
        const { data } = await db.from(t).select("*").eq("ghl_location_id", B.T).limit(5);
        assert.equal((data ?? []).length, 0, `${t} returned school B rows`);
        const all = await db.from(t).select("*").limit(1000);
        assert.deepEqual(leaks(all.data ?? [], B), [], `${t} (unfiltered) leaked school B`);
      }
    });
    await check(`database (${role}): can't change or cancel school B's records`, async () => {
      await db.from("aircraft").update({ make_model: "HACKED" }).eq("id", B.aircraftId);
      await db.from("reservations").update({ status: "canceled" }).eq("id", B.reservationId);
      await db.from("people").update({ full_name: "HACKED" }).eq("id", B.studentPersonId);
      await db.from("reservations").delete().eq("id", B.reservationId);
      const ac = (await svc.from("aircraft").select("make_model").eq("id", B.aircraftId).single()).data!;
      const r = (await svc.from("reservations").select("status").eq("id", B.reservationId).maybeSingle()).data;
      const p = (await svc.from("people").select("full_name").eq("id", B.studentPersonId).single()).data!;
      assert.equal(ac.make_model, B.marker);
      assert.equal(r?.status, "checked_in", "school B flight status changed or deleted");
      assert.notEqual(p.full_name, "HACKED");
      const ins = await db.from("aircraft").insert({ ghl_location_id: B.T, tail_number: "NHACK", make_model: "x", current_hobbs: 0, current_tach: 0 }).select("id");
      assert.ok(ins.error || (ins.data ?? []).length === 0, "inserted a row into school B");
    });
    await check(`database (${role}): can't check in school B's flight`, async () => {
      const { error } = await db.rpc("check_in_reservation", { p_reservation_id: B.reservationId, p_hobbs_end: 200, p_tach_end: 200, p_cfi_minutes: null, p_squawks: [] });
      assert.ok(error, "check-in of school B's flight succeeded");
    });
  }

  const adminA = await createClientForClaims({ userId: "iso-admin", locationId: A.T, appRole: "admin" });
  const stuA = await createClientForClaims({ userId: A.studentUserId, locationId: A.T, appRole: "student" });
  await check("app loaders for school A show none of school B", async () => {
    const out = {
      dispatch: await loadDispatchData(adminA, A.T, undefined, "admin"),
      squawks: await loadSquawks(adminA, A.T, "admin"),
      maintenance: await loadMaintenanceData(adminA, A.T, "admin"),
      myFlights: await loadMyFlights(stuA, A.T, A.studentUserId),
      billing: await loadBillingOverview(A.T),
      myAccount: await loadMyAccount(A.T, A.studentUserId),
    };
    assert.deepEqual(leaks(out, B), []);
    assert.ok(JSON.stringify(out.dispatch).includes(A.marker), "sanity: school A sees its own data");
  });
  await check("app loaders refuse school B's ids when asked as school A", async () => {
    assert.equal(await loadStudentAccount(A.T, B.studentPersonId), null);
    assert.equal(await loadReceipt(A.T, B.reservationId), null);
    assert.equal(await loadMyAccount(A.T, B.studentUserId), null);
    assert.deepEqual(leaks(await loadDispatchData(adminA, B.T, undefined, "admin"), B), [], "dispatch loader with school B's key");
    assert.deepEqual(leaks(await loadSquawks(adminA, B.T, "admin"), B), [], "squawk loader with school B's key");
  });
} finally {
  await cleanup();
}
console.log(failures ? `\n${failures} isolation check(s) FAILED` : "\nAll isolation checks passed");
process.exit(failures ? 1 : 0);
