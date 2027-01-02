import "server-only";
import crypto from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { addDays, todayInTz, zonedToUtcMs } from "@/lib/dispatch/time";
import { ensureSchoolLocation } from "@/lib/saas/location";
import { createTeamMember, syncAllMembersToDispatch } from "@/lib/saas/store";
import { allRows } from "@/lib/supabase/all-rows";
import { createServiceClient } from "@/lib/supabase/service";
import { DEMO_PREFIX, DEMO_TTL_HOURS } from "./tenant";

const TZ = "America/Chicago";
export type DemoRole = "admin" | "cfi" | "student";

const STAFF = [
  { key: "admin", name: "Jordan Hayes", role: "admin" as const },
  { key: "dsp", name: "Pat Lee", role: "dispatcher" as const },
  { key: "cfi1", name: "Maria Ortiz", role: "cfi" as const },
  { key: "cfi2", name: "Kevin Nguyen", role: "cfi" as const },
  { key: "cfi3", name: "Sam Miller", role: "cfi" as const },
];
// The last one (Noah) isn't in the schedule rotation: he last flew 23 days ago and has nothing booked ("stalled").
const STUDENTS = ["Jamie Carter", "Avery Brooks", "Riya Patel", "Daniel Kim", "Lena Shaw", "Tomas Reyes", "Emma Walsh", "Ben Okafor", "Noah Fischer"];
const ROTATION = STUDENTS.length - 1;
// Certificated pilots who did most of the flying in the two months before, so the dashboard has real history
// without pushing the student pilots' hours past their checkrides.
const RENTERS = ["Grace Lin", "Owen Price", "Maya Torres", "Luke Bennett", "Hannah Cole", "Eli Foster"];
const HISTORY_START = -63;
const NOAH_LAST = -23;
const FLEET = [
  { tail: "N172FL", model: "Cessna 172S", rate: 16500, hobbs: 4812.4, tach: 3920.1, to100: 42.6, annualDays: 118 },
  { tail: "N28PA", model: "Piper Archer", rate: 17500, hobbs: 3190.8, tach: 2711.5, to100: 8.4, annualDays: 61 },
  { tail: "N152TW", model: "Cessna 152", rate: 13500, hobbs: 7015.2, tach: 6102.9, to100: 68.1, annualDays: 240 },
  { tail: "N940DA", model: "Diamond DA40", rate: 19500, hobbs: 2210.3, tach: 1904.7, to100: 31.0, annualDays: 180 },
];
const NOTES = ["Steep turns & slow flight", "Pattern work, short/soft field", "Stalls and emergency procedures", "VOR & GPS approaches", "Night currency", "Checkride prep", "Cross-country to KOSH"];
const SLOTS: [number, number, number][] = [[8, 0, 2], [10, 30, 2], [13, 30, 2], [16, 0, 2]]; // local start hh, mm, hours

/** Deterministic 0..1 from a string, so a demo always looks the same shape. */
const rand = (s: string) => (crypto.createHash("sha256").update(s).digest().readUInt32BE(0) / 2 ** 32);

/**
 * Builds a fresh demo school: staff, students, fleet with rates, two months of flown and billed flights,
 * a week of bookings ahead, payments, and a couple of squawks. Returns the tenant key and the members to
 * sign in as. Everyone's email is on the reserved ".invalid" domain, so nothing could ever be delivered.
 */
export async function createDemoSchool(): Promise<{ tenantKey: string; members: Record<DemoRole, { id: string; name: string; email: string }> }> {
  const svc = createServiceClient();
  const id = crypto.randomBytes(4).toString("hex");
  const tenantKey = `${DEMO_PREFIX}${id}`;
  const { data: org, error } = await svc.from("organizations").insert({
    tenant_key: tenantKey, name: "Cedar Ridge Aviation (demo)", home_icao: "KMSN", timezone: TZ,
    plan_tier: "pro", subscription_status: "active", monthly_price_cents: 0, contact_email: null,
  }).select("id").single();
  if (error || !org) throw new Error(`demo org: ${error?.message}`);
  const orgId = String(org.id);

  try {
    await ensureSchoolLocation(tenantKey);
    const passwordHash = await hashPassword(crypto.randomBytes(24).toString("base64url")); // nobody signs in with a password
    const people = [...STAFF, ...[...STUDENTS, ...RENTERS].map((name, i) => ({ key: `stu${i + 1}`, name, role: "student" as const }))];
    const made = await Promise.all(people.map((p) => {
      const username = `demo-${id}-${p.key}`;
      return createTeamMember({
        organizationId: orgId, fullName: p.name, email: `${username}@demo.flightlineos.invalid`, phoneE164: "", role: p.role, username,
        passwordHash, mustChangePassword: false, smsEnabled: false, calendarInvitesEnabled: false, certificateNumber: "",
        // Students get medicals on file (Daniel's runs out in 9 days, for the Training page).
        medicalExpiresAt: p.role === "student" ? addDays(todayInTz(TZ), p.key === "stu4" ? 9 : 200 + people.indexOf(p) * 37) : "",
      }).then((m) => ({ ...p, member: m }));
    }));
    await syncAllMembersToDispatch(orgId);

    const { data: rows } = await svc.from("people").select("id, ghl_user_id, role").eq("ghl_location_id", tenantKey);
    const personId = (memberId: string) => String(rows?.find((r) => r.ghl_user_id === memberId)?.id);
    const cfis = made.filter((m) => m.role === "cfi").map((m) => personId(m.member.id));
    const students = made.filter((m) => m.role === "student").map((m) => personId(m.member.id));
    const admin = made.find((m) => m.key === "admin")!.member;
    await svc.from("people").update({ flight_rate_cents: 6500, ground_rate_cents: 5500 }).in("id", cfis);

    // ---- fleet
    const today = todayInTz(TZ);
    const fleet = await Promise.all(FLEET.map(async (a) => {
      const { data } = await svc.from("aircraft").insert({
        ghl_location_id: tenantKey, tail_number: a.tail, make_model: a.model, is_for_hire: true, hourly_rate_cents: a.rate,
        current_hobbs: a.hobbs, current_tach: a.tach, next_100hr_tach: Math.round((a.tach + a.to100) * 10) / 10,
        annual_due_date: addDays(today, a.annualDays), elt_due_date: addDays(today, a.annualDays + 40), transponder_due_date: addDays(today, 300),
      }).select("id").single();
      return { ...a, id: String(data!.id), hobbsNow: a.hobbs, tachNow: a.tach };
    }));

    // ---- flights: lanes never share an airplane, instructor or student within a slot, so nothing overlaps
    type Flight = { day: number; start: number; end: number; type: "dual" | "solo" | "ground"; ac: number | null; cfi: number | null; stu: number; note: string; past: boolean };
    const flights: Flight[] = [];
    const now = Date.now();
    for (let day = -7; day <= 6; day++) {
      const date = addDays(today, day);
      const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
      SLOTS.forEach(([hh, mm, hrs], slot) => {
        for (let lane = 0; lane < 3; lane++) {
          const r = rand(`${id}:${day}:${slot}:${lane}`);
          if (r > (day === 0 ? 0.85 : dow === 0 ? 0.25 : 0.5)) continue;
          const start = zonedToUtcMs(date, hh, mm, TZ);
          const end = start + hrs * 3600e3;
          const type = r < 0.08 ? "ground" : r < 0.2 && lane !== 0 ? "solo" : "dual";
          flights.push({ day, start, end, type, ac: type === "ground" ? null : lane, cfi: type === "solo" ? null : lane, stu: (Math.abs(day) * 5 + slot * 3 + lane) % ROTATION, note: NOTES[Math.floor(r * 1000) % NOTES.length], past: end < now });
        }
      });
    }
    // The two months before: a school that's been getting busier, flown by the renters.
    for (let day = HISTORY_START; day < -7; day++) {
      const date = addDays(today, day);
      const sunday = new Date(`${date}T12:00:00Z`).getUTCDay() === 0;
      const busy = 0.24 + 0.2 * ((day - HISTORY_START) / (-7 - HISTORY_START));
      SLOTS.forEach(([hh, mm, hrs], slot) => {
        for (let lane = 0; lane < FLEET.length; lane++) {
          if (day === NOAH_LAST && lane === 0) continue; // the airplane and instructor for Noah's last lesson, below
          const r = rand(`${id}:h:${day}:${slot}:${lane}`);
          if (r > (sunday ? busy / 2 : busy)) continue;
          const start = zonedToUtcMs(date, hh, mm, TZ);
          const dual = lane < cfis.length;
          flights.push({ day, start, end: start + hrs * 3600e3, type: dual ? "dual" : "solo", ac: lane, cfi: dual ? lane : null, stu: STUDENTS.length + ((Math.abs(day) + slot + lane) % RENTERS.length), note: dual ? NOTES[Math.floor(r * 1000) % NOTES.length] : "Rental", past: true });
        }
      });
    }
    // One upcoming solo goes to Riya, whose solo endorsement has expired, so the board shows the red warning.
    const riya = flights.find((f) => f.type === "solo" && !f.past && f.day >= 1 && !flights.some((o) => o !== f && o.stu === 2 && o.start < f.end && f.start < o.end));
    if (riya) riya.stu = 2;
    // The guided demo starts with checking in a flight: keep the most recent finished lesson waiting for check-in.
    const waiting = flights.filter((f) => f.past && f.type === "dual" && f.ac !== null && f.cfi !== null).sort((x, y) => y.end - x.end)[0];
    if (waiting) waiting.past = false;
    const { data: res, error: rErr } = await svc.from("reservations").insert(flights.map((f) => ({
      ghl_location_id: tenantKey, flight_type: f.type, status: "booked", student_id: students[f.stu],
      aircraft_id: f.ac === null ? null : fleet[f.ac].id, cfi_id: f.cfi === null ? null : cfis[f.cfi],
      start_time: new Date(f.start).toISOString(), end_time: new Date(f.end).toISOString(),
      estimated_tach_hours: f.ac === null ? null : 1.5, notes: f.note, created_by: admin.id,
    }))).select("id, start_time");
    if (rErr || !res) throw new Error(`demo flights: ${rErr?.message}`);
    const ids = res.map((r) => String(r.id)); // INSERT … RETURNING keeps the order of the rows sent

    // ---- check in the flights that already happened, oldest first so the meters climb in order
    const flown = flights.map((f, i) => ({ f, id: ids[i] })).filter((x) => x.f.past).sort((a, b) => a.f.start - b.f.start);
    const checkinRows = flown.map(({ f, id: rid }) => {
      const hobbs = f.ac === null ? 0 : Math.round((1.1 + rand(rid) * 0.8) * 10) / 10;
      const ac = f.ac === null ? null : fleet[f.ac];
      const hs = ac?.hobbsNow ?? null; const ts = ac?.tachNow ?? null;
      if (ac) { ac.hobbsNow = Math.round((ac.hobbsNow + hobbs) * 10) / 10; ac.tachNow = Math.round((ac.tachNow + hobbs * 0.85) * 10) / 10; }
      return {
        ghl_location_id: tenantKey, reservation_id: rid, hobbs_start: hs, hobbs_end: ac?.hobbsNow ?? null, tach_start: ts, tach_end: ac?.tachNow ?? null,
        billed_rate_cents: ac?.rate ?? 0, cfi_minutes: f.cfi === null ? 0 : f.type === "ground" ? 120 : Math.round(hobbs * 60), checked_in_by: admin.id,
        created_at: new Date(f.end).toISOString(),
      };
    });
    if (checkinRows.length) {
      // The billing trigger writes each flight's charges; then date them to the flight instead of today.
      const { data: cis, error: cErr } = await svc.from("checkins").insert(checkinRows).select("id, created_at");
      if (cErr || !cis) throw new Error(`demo checkins: ${cErr?.message}`);
      const flownAt = new Map(cis.map((c) => [String(c.id), c.created_at]));
      const { data: charges, error: lErr } = await allRows((a, b) => svc.from("ledger_entries").select("*").eq("ghl_location_id", tenantKey).order("id").range(a, b));
      if (lErr) throw new Error(`demo charges: ${lErr.message}`);
      const { error: uErr } = await svc.from("ledger_entries").upsert(charges.map((l) => ({ ...l, created_at: flownAt.get(String(l.checkin_id)) ?? l.created_at })));
      if (uErr) throw new Error(`demo charge dates: ${uErr.message}`);
      await svc.from("reservations").update({ status: "checked_in" }).in("id", flown.map((x) => x.id));
    }
    // Inspection countdowns are set after the history so "N28PA: 100-hour due soon" stays a warning, not a grounding.
    await Promise.all(fleet.map((a) => svc.from("aircraft").update({
      current_hobbs: a.hobbsNow, current_tach: a.tachNow, next_100hr_tach: Math.round((a.tachNow + a.to100) * 10) / 10, status: "available", grounded_reason: null,
    }).eq("id", a.id)));

    // ---- payments: everyone settles up weekly until a few days ago, one prepaid, a couple owe money
    const { data: ledger } = await allRows((a, b) => svc.from("ledger_entries").select("student_id, amount_cents, created_at").eq("ghl_location_id", tenantKey).order("id").range(a, b));
    const payments = students.flatMap((sid, i) => {
      if (i === 5) return []; // Tomas hasn't paid yet
      // Owen (a renter) stopped paying two weeks ago.
      const cutoff = now - (i === STUDENTS.length + 1 ? 14 : (i % 3) + 1.5) * 86400e3;
      const weekly = new Map<number, number>();
      for (const l of ledger) {
        const at = Date.parse(String(l.created_at));
        if (l.student_id !== sid || at >= cutoff) continue;
        const week = Math.floor((cutoff - at) / (7 * 86400e3));
        weekly.set(week, (weekly.get(week) ?? 0) + Number(l.amount_cents));
      }
      if (i === 2) weekly.set(0, (weekly.get(0) ?? 0) + 100000); // Riya bought a $1,000 block
      return [...weekly].filter(([, amount]) => amount > 0).map(([week, amount]) => ({
        ghl_location_id: tenantKey, student_id: sid, kind: "payment", method: i % 3 === 0 ? "cash" : "card", amount_cents: -amount,
        description: i === 2 && week === 0 ? "Payment · Card · Prepaid block" : `Payment · ${i % 3 === 0 ? "Cash" : "Card"}`, created_by: admin.id, created_at: new Date(cutoff - week * 7 * 86400e3).toISOString(),
      }));
    });
    if (payments.length) await svc.from("ledger_entries").insert(payments);

    // ---- endorsements: Jamie's solo endorsement runs out soon, Riya's has expired (her solo flights show red)
    const endorse = (stu: number, kind: string, issuedDaysAgo: number, expiresInDays: number | null, aircraft: string | null = "Cessna 172") => ({
      ghl_location_id: tenantKey, student_id: students[stu], kind, aircraft, issued_on: addDays(today, -issuedDaysAgo),
      expires_on: expiresInDays === null ? null : addDays(today, expiresInDays), cfi_id: cfis[stu % cfis.length],
      cfi_name: STAFF.filter((x) => x.role === "cfi")[stu % cfis.length]?.name ?? null, created_by: admin.id,
    });
    const { error: eErr } = await svc.from("endorsements").insert([
      endorse(0, "pre_solo_knowledge", 95, null, null), endorse(0, "solo", 80, 10),
      endorse(1, "solo", 30, 60), endorse(1, "solo_xc", 20, null),
      endorse(2, "solo", 95, -5),
      endorse(3, "pre_solo_knowledge", 6, null, null),
      endorse(4, "solo", 45, 45), endorse(4, "solo_xc", 40, null), endorse(4, "knowledge_test", 30, null, null),
      endorse(5, "solo", 12, 78), endorse(6, "solo", 50, 40), endorse(7, "solo", 3, 87),
    ]);
    if (eErr) console.error("[demo] endorsements not seeded", eErr.message);

    // ---- flight time details (cross-country, night, instrument, landings) from each flight's lesson topic,
    //      plus hours some students logged before, so the progress bars look like a real school
    const timeRows = flown.flatMap(({ f, id: rid }, i) => {
      if (f.ac === null) return [];
      const h = checkinRows[i].hobbs_end !== null && checkinRows[i].hobbs_start !== null ? Math.round((checkinRows[i].hobbs_end! - checkinRows[i].hobbs_start!) * 10) / 10 : 0;
      const solo = f.type === "solo";
      const xc = /Cross-country/.test(f.note) ? h : 0;
      const night = !solo && /Night/.test(f.note) ? h : 0;
      const inst = !solo && /approaches/i.test(f.note) ? Math.min(h, 1.0) : 0;
      if (!xc && !night && !inst && !solo) return [];
      return [{
        ghl_location_id: tenantKey, reservation_id: rid, student_id: students[f.stu], xc_hours: xc, night_hours: night, instrument_hours: inst,
        night_landings: night ? 5 : 0, towered_landings: solo && xc ? 2 : 0, night_xc_100nm: false, long_solo_xc: false, updated_by: admin.id,
      }];
    });
    if (timeRows.length) {
      const { error: tErr } = await svc.from("flight_times").insert(timeRows);
      if (tErr) console.error("[demo] flight times not seeded", tErr.message);
    }
    const prior = (stu: number, total: number, dual: number, solo: number, extra: Record<string, number | boolean> = {}) => ({
      student_id: students[stu], ghl_location_id: tenantKey, total, dual, solo, updated_by: admin.id,
      // A multi-row insert sends every column, so give each one a value (missing keys would be null, not the default).
      xc_dual: 0, night_dual: 0, instrument: 0, solo_xc: 0, night_landings: 0, towered_landings: 0, night_xc_100nm: false, long_solo_xc: false, ...extra,
    });
    const { error: pErr } = await svc.from("prior_flight_time").insert([
      prior(1, 24.6, 17.2, 7.4, { xc_dual: 3.1, night_dual: 1.2, instrument: 2.0, solo_xc: 2.3, night_landings: 4, towered_landings: 3 }),
      prior(2, 31.8, 20.4, 11.4, { xc_dual: 3.4, night_dual: 3.1, instrument: 3.0, solo_xc: 4.1, night_landings: 10, towered_landings: 3, night_xc_100nm: true }),
      prior(4, 36.2, 22.0, 14.2, { xc_dual: 4.0, night_dual: 3.2, instrument: 3.2, solo_xc: 5.6, night_landings: 11, towered_landings: 4, night_xc_100nm: true, long_solo_xc: true }),
      prior(5, 9.5, 9.5, 0),
    ]);
    if (pErr) console.error("[demo] prior hours not seeded", pErr.message);
    // Noah: one lesson 23 days ago, nothing since.
    {
      const start = zonedToUtcMs(addDays(today, NOAH_LAST), 10, 30, TZ);
      const { data: nr, error: nrErr } = await svc.from("reservations").insert({
        ghl_location_id: tenantKey, flight_type: "dual", status: "booked", student_id: students[8], aircraft_id: fleet[0].id, cfi_id: cfis[0],
        start_time: new Date(start).toISOString(), end_time: new Date(start + 2 * 3600e3).toISOString(), estimated_tach_hours: 1.5, notes: "Steep turns & slow flight", created_by: admin.id,
      }).select("id").single();
      if (nrErr) console.error("[demo] stalled student not seeded", nrErr.message);
      if (nr) {
        await svc.from("checkins").insert({ ghl_location_id: tenantKey, reservation_id: nr.id, hobbs_start: 1000.0, hobbs_end: 1001.4, tach_start: 800.0, tach_end: 801.2, billed_rate_cents: fleet[0].rate, cfi_minutes: 84, checked_in_by: admin.id, created_at: new Date(start + 2 * 3600e3).toISOString() });
        await svc.from("reservations").update({ status: "checked_in" }).eq("id", nr.id);
        await svc.from("ledger_entries").update({ created_at: new Date(start + 2 * 3600e3).toISOString() }).eq("reservation_id", nr.id);
      }
      await svc.from("prior_flight_time").insert(prior(8, 12.3, 12.3, 0));
    }
    // Ben and the renters already hold private certificates; everyone else is a student pilot.
    await svc.from("people").update({ certificates_held: ["student"] }).in("id", students.filter((_, i) => i !== 7 && i < STUDENTS.length));
    await svc.from("people").update({ training_goal: "none", certificates_held: ["private"] }).in("id", students.filter((_, i) => i === 7 || i >= STUDENTS.length));

    // ---- lesson notes on each student's latest flown lesson, so "Last time" shows on their next flight
    const SAMPLE_NOTES = [
      { covered: ["Steep turns", "Slow flight", "Power-off stalls"], work_on: "Holding altitude in steep turns (±100 ft). Roll out on the heading.", next_up: "Power-on stalls, then pattern work", went_well: "Smooth stall recoveries" },
      { covered: ["Pattern work", "Crosswind landings", "Go-arounds"], work_on: "Crab-to-slip transition in the flare. Keep the upwind aileron in.", next_up: "Short and soft field landings", went_well: "Consistent pattern altitudes" },
      { covered: ["Short field", "Soft field", "Forward slips"], work_on: "Hitting the touchdown point. Pick it earlier and fly the numbers.", next_up: "Emergency procedures and engine-out landings", went_well: null },
      { covered: ["Navigation / XC", "Diversion", "Radio calls"], work_on: "Checkpoint timing. Write the ETA down before you pass it.", next_up: "Solo cross-country planning", went_well: "Great flight following calls" },
      { covered: ["Hood work", "Approaches", "Holds"], work_on: "Hold entries. Decide the entry before you reach the fix.", next_up: "VOR approach to KJVL", went_well: null },
    ];
    const lastFlown = new Map<number, { f: Flight; id: string }>();
    for (const x of flown) if (x.f.cfi !== null && x.f.stu < STUDENTS.length) lastFlown.set(x.f.stu, x);
    const noteRows = [...lastFlown.entries()].map(([stu, { f, id: rid }], i) => {
      const n = SAMPLE_NOTES[(stu + i) % SAMPLE_NOTES.length];
      return {
        ghl_location_id: tenantKey, reservation_id: rid, student_id: students[stu], cfi_id: cfis[f.cfi!],
        cfi_name: STAFF.filter((x) => x.role === "cfi")[f.cfi!]?.name ?? null, lesson_date: addDays(today, f.day),
        flight_type: f.type, tail: f.ac === null ? null : fleet[f.ac].tail, covered: n.covered, went_well: n.went_well,
        work_on: n.work_on, next_up: n.next_up, notified_at: new Date(f.end).toISOString(), created_by: admin.id,
      };
    });
    if (noteRows.length) {
      const { error: nErr } = await svc.from("lesson_debriefs").insert(noteRows);
      if (nErr) console.error("[demo] lesson notes not seeded", nErr.message);
    }

    // ---- squawks
    await svc.from("squawks").insert([
      { ghl_location_id: tenantKey, aircraft_id: fleet[1].id, reported_by: made.find((m) => m.key === "cfi2")!.member.id, description: "Left landing light inop", severity: "minor", status: "open" },
      { ghl_location_id: tenantKey, aircraft_id: fleet[0].id, reported_by: made.find((m) => m.key === "cfi1")!.member.id, description: "Pilot door seal torn at the top corner", severity: "minor", status: "resolved", resolved_at: new Date(now - 4 * 86400e3).toISOString() },
    ]);

    // Seeding queued webhook events like real bookings would; a demo never sends them.
    await svc.from("webhook_outbox").delete().eq("ghl_location_id", tenantKey);

    const pick = (key: string) => { const m = made.find((x) => x.key === key)!.member; return { id: m.id, name: m.fullName, email: m.email }; };
    return { tenantKey, members: { admin: pick("admin"), cfi: pick("cfi1"), student: pick("stu1") } };
  } catch (e) {
    await deleteDemoSchool(tenantKey).catch(() => undefined);
    throw e;
  }
}

/** The member to sign in as when a demo visitor switches roles. Null if the demo is gone. */
export async function findDemoMember(tenantKey: string, role: DemoRole): Promise<{ id: string; name: string; email: string } | null> {
  if (!tenantKey.startsWith(DEMO_PREFIX)) return null;
  const key = { admin: "admin", cfi: "cfi1", student: "stu1" }[role];
  const username = `demo-${tenantKey.slice(DEMO_PREFIX.length)}-${key}`;
  const svc = createServiceClient();
  const { data: prof } = await svc.from("profiles").select("id, full_name, email").eq("username", username).maybeSingle();
  if (!prof) return null;
  const { data: mem } = await svc.from("organization_members").select("id, organizations!inner(tenant_key)").eq("profile_id", prof.id).eq("organizations.tenant_key", tenantKey).maybeSingle();
  return mem ? { id: String(mem.id), name: String(prof.full_name), email: String(prof.email) } : null;
}

/** Removes one demo school and everything in it. Refuses anything that isn't a demo. */
export async function deleteDemoSchool(tenantKey: string): Promise<void> {
  if (!tenantKey.startsWith(DEMO_PREFIX)) throw new Error("not a demo school");
  const svc = createServiceClient();
  for (const t of ["flight_times", "prior_flight_time", "lesson_debriefs", "endorsements", "ledger_entries", "squawks", "checkins", "flight_checkins", "webhook_outbox", "reservations", "aircraft", "people"]) {
    await svc.from(t).delete().eq("ghl_location_id", tenantKey);
  }
  await svc.from("locations").delete().eq("ghl_location_id", tenantKey);
  const { data: org } = await svc.from("organizations").select("id").eq("tenant_key", tenantKey).maybeSingle();
  if (!org) return;
  const { data: mem } = await svc.from("organization_members").select("profile_id").eq("organization_id", org.id);
  const profileIds = (mem ?? []).map((m) => String(m.profile_id));
  await svc.from("organization_members").delete().eq("organization_id", org.id);
  if (profileIds.length) await svc.from("profiles").delete().in("id", profileIds);
  await svc.from("organizations").delete().eq("id", org.id);
}

/** Deletes demos older than DEMO_TTL_HOURS (at most `limit` per call). Returns how many. */
export async function deleteExpiredDemos(limit = 25): Promise<number> {
  const cutoff = new Date(Date.now() - DEMO_TTL_HOURS * 3600e3).toISOString();
  const { data } = await createServiceClient().from("organizations").select("tenant_key")
    .like("tenant_key", `${DEMO_PREFIX}%`).lt("created_at", cutoff).limit(limit);
  let n = 0;
  for (const o of data ?? []) {
    try { await deleteDemoSchool(String(o.tenant_key)); n++; } catch (e) { console.error("[demo] cleanup failed", o.tenant_key, e); }
  }
  return n;
}

/** How many demos were started in the last hour (a global brake against scripted abuse). */
export async function recentDemoCount(): Promise<number> {
  const { count } = await createServiceClient().from("organizations").select("id", { count: "exact", head: true })
    .like("tenant_key", `${DEMO_PREFIX}%`).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
  return count ?? 0;
}
