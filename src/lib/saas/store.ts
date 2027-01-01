import { planFor } from "./plans";
import "server-only";
import { revokeSessions } from "@/lib/auth/live";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import type { AppRole } from "@/lib/session";

export type PlanTier = "starter" | "pro" | "fleet";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled";

export type SaasOrganization = {
  id: string;
  tenantKey: string;
  name: string;
  homeIcao: string;
  timezone: string;
  planTier: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  monthlyPriceCents: number;
  contactEmail: string;
  createdAt: string;
  stripeCustomerId?: string | null;
};

export type UserProfileRecord = {
  id: string;
  organizationId: string;
  fullName: string;
  email: string;
  phoneE164: string;
  role: AppRole;
  status: "active" | "suspended";
  smsEnabled: boolean;
  calendarInvitesEnabled: boolean;
  certificateNumber: string;
  medicalClass?: string;
  medicalExpiresAt: string;
  medicalDocUrl?: string;
  medicalDocName?: string;
  driverLicenseExpiresAt?: string;
  driverLicenseDocUrl?: string;
  driverLicenseDocName?: string;
  username?: string;
  mustChangePassword?: boolean;
};

/** Local-store member: the profile plus its password hash, which never leaves this module. */
type StoredMember = UserProfileRecord & { passwordHash?: string };

/** What sign-in needs: the member plus the stored hash. Only returned by findMemberCredentials. */
export type MemberCredentials = { member: UserProfileRecord; passwordHash: string | null };

export class StoreError extends Error {
  constructor(public code: "USERNAME_TAKEN" | "EMAIL_TAKEN" | "NOT_FOUND" | "DB_ERROR", message?: string) {
    super(message ?? code);
    this.name = "StoreError";
  }
}

type SaasState = { organizations: SaasOrganization[]; members: StoredMember[] };
const STORE_PATH = path.join(process.cwd(), ".data", "saas_state.json");
let memoryState: SaasState | null = null;

// Schools and members live in Supabase. The local store only backs local development without a service key.
const DEFAULT_STATE: SaasState = { organizations: [], members: [] };

function isReadOnlyFsError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "EROFS" || code === "EACCES" || code === "EPERM";
}

function readState(): SaasState {
  if (memoryState) return memoryState;
  try {
    if (fs.existsSync(STORE_PATH)) {
      memoryState = JSON.parse(fs.readFileSync(STORE_PATH, "utf8")) as SaasState;
      return memoryState;
    }
  } catch {}
  memoryState = structuredClone(DEFAULT_STATE);
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(memoryState, null, 2));
  } catch (err) {
    if (!isReadOnlyFsError(err)) throw err;
  }
  return memoryState;
}

function writeState(state: SaasState): void {
  memoryState = state;
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2));
  } catch (err) {
    if (!isReadOnlyFsError(err)) throw err;
  }
}

/** The monthly price recorded for a plan (Flightline or Flightline Pro). */
function priceCents(tier: PlanTier): number {
  return planFor(tier).priceMonthly * 100;
}

function mapOrgRow(r: Record<string, unknown>): SaasOrganization {
  return {
    id: String(r.id),
    tenantKey: String(r.tenant_key),
    name: String(r.name),
    homeIcao: String(r.home_icao),
    timezone: String(r.timezone),
    planTier: (r.plan_tier as PlanTier) || "pro",
    subscriptionStatus: (r.subscription_status as SubscriptionStatus) || "trialing",
    monthlyPriceCents: Number(r.monthly_price_cents ?? planFor(r.plan_tier as string).priceMonthly * 100),
    contactEmail: String(r.contact_email ?? ""),
    createdAt: String(r.created_at ?? new Date().toISOString()),
    stripeCustomerId: (r.stripe_customer_id as string | null) ?? null,
  };
}

export async function listOrganizations(): Promise<SaasOrganization[]> {
  try {
    const svc = createServiceClient();
    const { data, error } = await svc.from("organizations").select("*").order("created_at", { ascending: false });
    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((r) => mapOrgRow(r as Record<string, unknown>));
    }
  } catch {}
  return readState().organizations;
}

/** Looks up one organization in Supabase, falling back to the local store (members may live in either). */
export async function getOrganizationById(id: string): Promise<SaasOrganization | null> {
  try {
    const svc = createServiceClient();
    const { data, error } = await svc.from("organizations").select("*").eq("id", id).maybeSingle();
    if (!error && data) return mapOrgRow(data as Record<string, unknown>);
  } catch {}
  return readState().organizations.find((o) => o.id === id) ?? null;
}

/** Looks up one organization by tenant key in Supabase, falling back to the local store. */
export async function getOrganizationByTenantKey(tenantKey: string): Promise<SaasOrganization | null> {
  try {
    const svc = createServiceClient();
    const { data, error } = await svc.from("organizations").select("*").eq("tenant_key", tenantKey).maybeSingle();
    if (!error && data) return mapOrgRow(data as Record<string, unknown>);
  } catch {}
  return readState().organizations.find((o) => o.tenantKey === tenantKey) ?? null;
}

/** Resolves a session's locationId (tenant key, or an organization id from older trial sessions). */
export async function resolveOrganization(locationId: string): Promise<SaasOrganization | null> {
  return (await getOrganizationByTenantKey(locationId)) ?? (await getOrganizationById(locationId));
}

export async function createOrganizationClient(input: {
  name: string;
  homeIcao: string;
  timezone: string;
  planTier: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  contactEmail: string;
}): Promise<SaasOrganization> {
  const cleanName = input.name.trim();
  const cleanIcao = input.homeIcao.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "KLSE";
  const slugBase = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 20) || "school";
  const tenantKey = `org_${slugBase}_${crypto.randomBytes(2).toString("hex")}`;
  const monthlyPriceCents = priceCents(input.planTier);
  const cleanTimezone = input.timezone.trim() || "America/Chicago";
  const cleanEmail = input.contactEmail.trim();

  const svc = createServiceClient();
  const { data, error } = await svc
    .from("organizations")
    .insert({
      tenant_key: tenantKey,
      name: cleanName,
      home_icao: cleanIcao,
      timezone: cleanTimezone,
      plan_tier: input.planTier,
      subscription_status: input.subscriptionStatus,
      monthly_price_cents: monthlyPriceCents,
      contact_email: cleanEmail || null,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to create organization in Supabase: ${error?.message ?? "unknown error"}`);
  }

  return mapOrgRow(data as Record<string, unknown>);
}

/** Rolls back an organization created moments ago (e.g. its owner account couldn't be saved). */
export async function deleteOrganization(orgId: string): Promise<void> {
  const svc = serviceOrNull();
  if (svc) {
    const { error } = await svc.from("organizations").delete().eq("id", orgId);
    if (error) console.error("[store] deleteOrganization", error.message);
  }
  const state = readState();
  state.organizations = state.organizations.filter((o) => o.id !== orgId);
  writeState(state);
}

export async function updateOrganizationSubscription(
  orgId: string,
  patch: { planTier?: PlanTier; subscriptionStatus?: SubscriptionStatus }
): Promise<void> {
  const svc = createServiceClient();
  const upd: Record<string, unknown> = {};
  if (patch.planTier) {
    upd.plan_tier = patch.planTier;
    upd.monthly_price_cents = priceCents(patch.planTier);
  }
  if (patch.subscriptionStatus) upd.subscription_status = patch.subscriptionStatus;
  if (Object.keys(upd).length > 0) {
    const { error } = await svc.from("organizations").update(upd).eq("id", orgId);
    if (error) throw new Error(`Failed to update organization subscription: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------------------------
// Members
//
// Organizations created through the app live in Supabase and have uuid ids; the built-in demo
// organizations only exist in the local store. Member operations route by organization id, and
// Supabase errors are thrown rather than silently falling back to the (non-persistent on Vercel)
// local store, so a failed save can never look like a success.
// ---------------------------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isSupabaseId = (id: string) => UUID_RE.test(id);

function stripSecret({ passwordHash: _passwordHash, ...m }: StoredMember): UserProfileRecord {
  return m;
}

const PROFILE_COLUMNS =
  "id, full_name, email, phone_e164, sms_enabled, calendar_invites_enabled, certificate_number, medical_class, medical_expires_at, medical_doc_path, driver_license_expires_at, driver_license_doc_path, username, must_change_password";

function mapMemberRow(r: Record<string, unknown>, prof: Record<string, unknown>): UserProfileRecord {
  return {
    id: String(r.id),
    organizationId: String(r.organization_id),
    fullName: String(prof.full_name ?? ""),
    email: String(prof.email ?? ""),
    phoneE164: String(prof.phone_e164 ?? ""),
    role: (r.role as AppRole) || "student",
    status: (r.status as "active" | "suspended") || "active",
    smsEnabled: Boolean(prof.sms_enabled ?? true),
    calendarInvitesEnabled: Boolean(prof.calendar_invites_enabled ?? true),
    certificateNumber: String(prof.certificate_number ?? ""),
    medicalClass: prof.medical_class ? String(prof.medical_class) : undefined,
    medicalExpiresAt: String(prof.medical_expires_at ?? ""),
    medicalDocUrl: prof.medical_doc_path ? String(prof.medical_doc_path) : undefined,
    driverLicenseExpiresAt: prof.driver_license_expires_at ? String(prof.driver_license_expires_at) : undefined,
    driverLicenseDocUrl: prof.driver_license_doc_path ? String(prof.driver_license_doc_path) : undefined,
    username: prof.username ? String(prof.username) : undefined,
    mustChangePassword: Boolean(prof.must_change_password ?? false),
  };
}

/** Service client, or null when Supabase isn't configured (local dev without a service key). */
function serviceOrNull() {
  try {
    return createServiceClient();
  } catch {
    return null;
  }
}

export async function listTeamMembers(organizationId?: string): Promise<UserProfileRecord[]> {
  const local = readState().members.filter((m) => !organizationId || m.organizationId === organizationId).map(stripSecret);
  if (organizationId && !isSupabaseId(organizationId)) return local;

  const svc = serviceOrNull();
  if (!svc) return local;
  let query = svc.from("organization_members").select(`id, organization_id, role, status, profiles(${PROFILE_COLUMNS})`);
  if (organizationId) query = query.eq("organization_id", organizationId);
  const { data, error } = await query;
  if (error) {
    console.error("[store] listTeamMembers", error.message);
    return organizationId ? [] : local;
  }
  const remote = (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    return mapMemberRow(r, (r.profiles ?? {}) as Record<string, unknown>);
  });
  return organizationId ? remote : [...remote, ...local];
}

export async function isUsernameTaken(username: string): Promise<boolean> {
  const u = username.toLowerCase();
  if (readState().members.some((m) => m.username?.toLowerCase() === u)) return true;
  const svc = serviceOrNull();
  if (!svc) return false;
  const { data, error } = await svc.from("profiles").select("id").eq("username", u).limit(1);
  if (error) throw new StoreError("DB_ERROR", error.message);
  return (data ?? []).length > 0;
}

export async function isEmailTaken(email: string): Promise<boolean> {
  const e = email.trim().toLowerCase();
  if (readState().members.some((m) => m.email.toLowerCase() === e)) return true;
  const svc = serviceOrNull();
  if (!svc) return false;
  const { data, error } = await svc.from("profiles").select("id").eq("email", e).limit(1);
  if (error) throw new StoreError("DB_ERROR", error.message);
  return (data ?? []).length > 0;
}

export async function createTeamMember(
  input: Omit<UserProfileRecord, "id" | "status"> & { passwordHash?: string }
): Promise<UserProfileRecord> {
  const { passwordHash, ...profile } = input;
  const cleanEmail = profile.email.trim().toLowerCase();
  const cleanName = profile.fullName.trim();
  const username = profile.username?.trim().toLowerCase() || undefined;
  const orgId = profile.organizationId;
  if (!orgId) throw new StoreError("NOT_FOUND", "Missing organization");
  if (username && (await isUsernameTaken(username))) throw new StoreError("USERNAME_TAKEN");

  if (!isSupabaseId(orgId)) {
    const state = readState();
    if (cleanEmail && state.members.some((m) => m.email.toLowerCase() === cleanEmail)) throw new StoreError("EMAIL_TAKEN");
    const record: StoredMember = {
      ...profile,
      id: `usr_${crypto.randomBytes(4).toString("hex")}`,
      status: "active",
      organizationId: orgId,
      fullName: cleanName,
      email: cleanEmail,
      username,
      passwordHash,
      mustChangePassword: profile.mustChangePassword ?? false,
    };
    state.members.unshift(record);
    writeState(state);
    return stripSecret(record);
  }

  const svc = createServiceClient();
  // Profiles are never shared or overwritten: updating an existing profile here would let one
  // school's admin set the password of another school's user.
  const { data: existing, error: lookupErr } = await svc.from("profiles").select("id").eq("email", cleanEmail).limit(1);
  if (lookupErr) throw new StoreError("DB_ERROR", lookupErr.message);
  if ((existing ?? []).length > 0) throw new StoreError("EMAIL_TAKEN");

  const { data: prof, error: profErr } = await svc
    .from("profiles")
    .insert({
      full_name: cleanName,
      email: cleanEmail,
      phone_e164: profile.phoneE164 || null,
      sms_enabled: profile.smsEnabled,
      calendar_invites_enabled: profile.calendarInvitesEnabled,
      certificate_number: profile.certificateNumber || null,
      medical_class: profile.medicalClass ?? null,
      medical_expires_at: profile.medicalExpiresAt || null,
      medical_doc_path: profile.medicalDocUrl ?? null,
      driver_license_expires_at: profile.driverLicenseExpiresAt || null,
      driver_license_doc_path: profile.driverLicenseDocUrl ?? null,
      username: username ?? null,
      password_hash: passwordHash ?? null,
      must_change_password: profile.mustChangePassword ?? false,
    })
    .select("id")
    .single();
  if (profErr || !prof) {
    if (profErr?.code === "23505") throw new StoreError(profErr.message.includes("username") ? "USERNAME_TAKEN" : "EMAIL_TAKEN");
    throw new StoreError("DB_ERROR", profErr?.message);
  }

  const { data: mem, error: memErr } = await svc
    .from("organization_members")
    .insert({ organization_id: orgId, profile_id: prof.id, role: profile.role, status: "active" })
    .select("id")
    .single();
  if (memErr || !mem) {
    await svc.from("profiles").delete().eq("id", prof.id);
    throw new StoreError("DB_ERROR", memErr?.message);
  }

  await syncMemberToDispatch(orgId, String(mem.id));
  return { ...profile, id: String(mem.id), status: "active", organizationId: orgId, fullName: cleanName, email: cleanEmail, username };
}

/** Sign-in lookup. The only function that returns a password hash. */
export async function findMemberCredentials(username: string): Promise<MemberCredentials | null> {
  const u = username.toLowerCase();
  const local = readState().members.find((m) => m.username?.toLowerCase() === u);
  if (local) return { member: stripSecret(local), passwordHash: local.passwordHash ?? null };

  const svc = serviceOrNull();
  if (!svc) return null;
  const { data, error } = await svc
    .from("profiles")
    .select(`${PROFILE_COLUMNS}, password_hash, organization_members(id, organization_id, role, status)`)
    .eq("username", u)
    .maybeSingle();
  if (error) throw new StoreError("DB_ERROR", error.message);
  if (!data) return null;
  const prof = data as Record<string, unknown>;
  const memberships = (prof.organization_members ?? []) as Record<string, unknown>[];
  const membership = memberships.find((m) => m.status === "active") ?? memberships[0];
  if (!membership) return null;
  return { member: mapMemberRow(membership, prof), passwordHash: prof.password_hash ? String(prof.password_hash) : null };
}

export async function getMemberById(memberId: string): Promise<UserProfileRecord | null> {
  const local = readState().members.find((m) => m.id === memberId);
  if (local) return stripSecret(local);
  if (!isSupabaseId(memberId)) return null;
  const svc = serviceOrNull();
  if (!svc) return null;
  const { data, error } = await svc
    .from("organization_members")
    .select(`id, organization_id, role, status, profiles(${PROFILE_COLUMNS})`)
    .eq("id", memberId)
    .maybeSingle();
  if (error) throw new StoreError("DB_ERROR", error.message);
  if (!data) return null;
  const r = data as Record<string, unknown>;
  return mapMemberRow(r, (r.profiles ?? {}) as Record<string, unknown>);
}

/** Sets a member's password. Scoped to organizationId so admins can only reset their own school's members. */
export async function setMemberPassword(
  organizationId: string,
  memberId: string,
  passwordHash: string,
  mustChangePassword: boolean
): Promise<void> {
  if (!isSupabaseId(organizationId)) {
    const state = readState();
    const m = state.members.find((x) => x.id === memberId && x.organizationId === organizationId);
    if (!m) throw new StoreError("NOT_FOUND");
    m.passwordHash = passwordHash;
    m.mustChangePassword = mustChangePassword;
    writeState(state);
    return;
  }
  const svc = createServiceClient();
  const { data: mem, error } = await svc
    .from("organization_members")
    .select("profile_id")
    .eq("id", memberId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new StoreError("DB_ERROR", error.message);
  if (!mem) throw new StoreError("NOT_FOUND");
  const { error: updErr } = await svc
    .from("profiles")
    .update({ password_hash: passwordHash, must_change_password: mustChangePassword })
    .eq("id", mem.profile_id);
  if (updErr) throw new StoreError("DB_ERROR", updErr.message);
  await revokeSessions(String(mem.profile_id)); // a new password signs out every existing session
}

/**
 * Name, email, phone and medical. Scoped to organizationId. medical === undefined leaves it alone; email === undefined leaves the email alone
 * (people editing their own profile can't change it). Mirrors the change onto the Dispatch board.
 */
export async function updateMemberDetails(
  organizationId: string,
  memberId: string,
  d: { fullName: string; phoneE164: string; email?: string; medical?: { medicalClass: string; medicalExpiresAt: string } }
): Promise<void> {
  if (!isSupabaseId(organizationId)) {
    const state = readState();
    const m = state.members.find((x) => x.id === memberId && x.organizationId === organizationId);
    if (!m) throw new StoreError("NOT_FOUND");
    if (d.email && state.members.some((x) => x.id !== memberId && x.email.toLowerCase() === d.email)) throw new StoreError("EMAIL_TAKEN");
    m.fullName = d.fullName; m.phoneE164 = d.phoneE164;
    if (d.email) m.email = d.email;
    if (d.medical) { m.medicalClass = d.medical.medicalClass || undefined; m.medicalExpiresAt = d.medical.medicalExpiresAt; }
    writeState(state);
    return;
  }
  const svc = createServiceClient();
  const { data: mem, error } = await svc.from("organization_members").select("profile_id").eq("id", memberId).eq("organization_id", organizationId).maybeSingle();
  if (error) throw new StoreError("DB_ERROR", error.message);
  if (!mem) throw new StoreError("NOT_FOUND");
  const values: Record<string, unknown> = { full_name: d.fullName, phone_e164: d.phoneE164 || null };
  if (d.medical) { values.medical_class = d.medical.medicalClass || null; values.medical_expires_at = d.medical.medicalExpiresAt || null; }
  if (d.email) {
    const { data: other, error: e2 } = await svc.from("profiles").select("id").eq("email", d.email).neq("id", mem.profile_id).limit(1);
    if (e2) throw new StoreError("DB_ERROR", e2.message);
    if ((other ?? []).length) throw new StoreError("EMAIL_TAKEN");
    values.email = d.email;
  }
  const { error: updErr } = await svc.from("profiles").update(values).eq("id", mem.profile_id);
  if (updErr) throw new StoreError(updErr.code === "23505" ? "EMAIL_TAKEN" : "DB_ERROR", updErr.message);
  await syncMemberToDispatch(organizationId, memberId);
}

/** Both mutations are scoped to organizationId so one school can never touch another's members. */
export async function toggleMemberStatus(organizationId: string, memberId: string): Promise<void> {
  if (!isSupabaseId(organizationId)) {
    const state = readState();
    state.members = state.members.map((m) =>
      m.id === memberId && m.organizationId === organizationId
        ? { ...m, status: m.status === "active" ? "suspended" : "active" }
        : m
    );
    writeState(state);
    return;
  }
  const svc = createServiceClient();
  const { data: current, error } = await svc
    .from("organization_members")
    .select("status")
    .eq("id", memberId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new StoreError("DB_ERROR", error.message);
  if (!current) throw new StoreError("NOT_FOUND");
  const nextStatus = current.status === "active" ? "suspended" : "active";
  const { error: updErr } = await svc
    .from("organization_members")
    .update({ status: nextStatus })
    .eq("id", memberId)
    .eq("organization_id", organizationId);
  if (updErr) throw new StoreError("DB_ERROR", updErr.message);
  await syncMemberToDispatch(organizationId, memberId);
}

export async function removeTeamMember(organizationId: string, memberId: string): Promise<void> {
  if (!isSupabaseId(organizationId)) {
    const state = readState();
    state.members = state.members.filter((m) => !(m.id === memberId && m.organizationId === organizationId));
    writeState(state);
    return;
  }
  const svc = createServiceClient();
  const { data: mem, error } = await svc
    .from("organization_members")
    .delete()
    .eq("id", memberId)
    .eq("organization_id", organizationId)
    .select("profile_id")
    .maybeSingle();
  if (error) throw new StoreError("DB_ERROR", error.message);
  if (mem) await deactivatePerson(organizationId, memberId);
  // Profiles belong to exactly one membership now; remove it so the username and email can be reused.
  if (mem?.profile_id) await svc.from("profiles").delete().eq("id", mem.profile_id);
}

// ---------------------------------------------------------------------------------------------
// Dispatch records. Dispatch, booking and the student portal read instructors and students from
// `people` (keyed by people.ghl_user_id = the member id the session carries). Team members are
// mirrored there so anyone added on the People page is bookable right away.
// ---------------------------------------------------------------------------------------------

/** Aircraft, people and flights all hang off a `locations` row keyed by the school's tenant key. */
export async function ensureLocationRow(tenantKey: string): Promise<void> {
  const svc = createServiceClient();
  const existing = await svc.from("locations").select("ghl_location_id").eq("ghl_location_id", tenantKey).maybeSingle();
  if (existing.error) throw new StoreError("DB_ERROR", existing.error.message);
  if (existing.data) return;
  const org = await getOrganizationByTenantKey(tenantKey);
  if (!org) throw new StoreError("NOT_FOUND", "school not found");
  const ins = await svc
    .from("locations")
    .upsert({ ghl_location_id: tenantKey, name: org.name, timezone: org.timezone || "America/Chicago" }, { onConflict: "ghl_location_id", ignoreDuplicates: true });
  if (ins.error) throw new StoreError("DB_ERROR", ins.error.message);
}

type PersonSync = { memberId: string; role: AppRole; fullName: string; email: string; active: boolean };

async function upsertPeople(tenantKey: string, rows: PersonSync[]): Promise<void> {
  if (rows.length === 0) return;
  await ensureLocationRow(tenantKey);
  const svc = createServiceClient();
  const { data: existing, error } = await svc
    .from("people")
    .select("id, ghl_user_id, role, full_name, email, active")
    .eq("ghl_location_id", tenantKey)
    .in("ghl_user_id", rows.map((r) => r.memberId));
  if (error) throw new StoreError("DB_ERROR", error.message);
  const byUser = new Map((existing ?? []).map((p) => [String(p.ghl_user_id), p as Record<string, unknown>]));
  for (const r of rows) {
    const values = { role: r.role, full_name: r.fullName, email: r.email || null, active: r.active };
    const cur = byUser.get(r.memberId);
    if (!cur) {
      const ins = await svc.from("people").insert({ ghl_location_id: tenantKey, ghl_user_id: r.memberId, ...values });
      if (ins.error) throw new StoreError("DB_ERROR", ins.error.message);
    } else if (cur.role !== values.role || cur.full_name !== values.full_name || (cur.email ?? null) !== values.email || cur.active !== values.active) {
      const upd = await svc.from("people").update(values).eq("id", String(cur.id));
      if (upd.error) throw new StoreError("DB_ERROR", upd.error.message);
    }
  }
}

/** Mirror one member into Dispatch. Never throws: the login itself already succeeded. */
export async function syncMemberToDispatch(organizationId: string, memberId: string): Promise<void> {
  try {
    if (!isSupabaseId(organizationId)) return;
    const [org, member] = await Promise.all([getOrganizationById(organizationId), getMemberById(memberId)]);
    if (!org || !member || member.organizationId !== organizationId) return;
    await upsertPeople(org.tenantKey, [{ memberId, role: member.role, fullName: member.fullName, email: member.email, active: member.status === "active" }]);
  } catch (e) {
    console.error("[store] syncMemberToDispatch", e);
  }
}

/** Mirror every member of a school (backfills people added before mirroring existed). Never throws. */
export async function syncAllMembersToDispatch(organizationId: string): Promise<void> {
  try {
    if (!isSupabaseId(organizationId)) return;
    const org = await getOrganizationById(organizationId);
    if (!org) return;
    const members = await listTeamMembers(organizationId);
    await upsertPeople(org.tenantKey, members.map((m) => ({ memberId: m.id, role: m.role, fullName: m.fullName, email: m.email, active: m.status === "active" })));
  } catch (e) {
    console.error("[store] syncAllMembersToDispatch", e);
  }
}

/** A removed member stays in past flights but can no longer be booked. Never throws. */
async function deactivatePerson(organizationId: string, memberId: string): Promise<void> {
  try {
    const org = await getOrganizationById(organizationId);
    if (!org) return;
    await createServiceClient().from("people").update({ active: false }).eq("ghl_location_id", org.tenantKey).eq("ghl_user_id", memberId);
  } catch (e) {
    console.error("[store] deactivatePerson", e);
  }
}
