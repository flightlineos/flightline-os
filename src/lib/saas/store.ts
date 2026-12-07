import "server-only";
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
};

type SaasState = { organizations: SaasOrganization[]; members: UserProfileRecord[] };
const STORE_PATH = path.join(process.cwd(), ".data", "saas_state.json");
let memoryState: SaasState | null = null;

const DEFAULT_STATE: SaasState = {
  organizations: [
    {
      id: "org_default_001",
      tenantKey: "dev_location_001",
      name: "La Crosse Aero & Dispatch",
      homeIcao: "KLSE",
      timezone: "America/Chicago",
      planTier: "pro",
      subscriptionStatus: "active",
      monthlyPriceCents: 19900,
      contactEmail: "dispatch@lacrosseaero.example",
      createdAt: "2026-10-01T00:00:00.000Z",
    },
    {
      id: "org_foley_002",
      tenantKey: "org_foley_5r4",
      name: "Gulf Coast Flight Academy",
      homeIcao: "5R4",
      timezone: "America/Chicago",
      planTier: "fleet",
      subscriptionStatus: "trialing",
      monthlyPriceCents: 34900,
      contactEmail: "chief@gulfcoastflight.example",
      createdAt: "2026-11-12T00:00:00.000Z",
    },
  ],
  members: [
    {
      id: "usr_101",
      organizationId: "org_default_001",
      fullName: "Kelly Vance",
      email: "kelly@flightlineos.example",
      phoneE164: "+16085550142",
      role: "admin",
      status: "active",
      smsEnabled: true,
      calendarInvitesEnabled: true,
      certificateNumber: "CFI-492810",
      medicalExpiresAt: "2027-08-31",
    },
    {
      id: "usr_102",
      organizationId: "org_default_001",
      fullName: "Jordan Patel",
      email: "jordan.cfi@flightlineos.example",
      phoneE164: "+16085550188",
      role: "cfi",
      status: "active",
      smsEnabled: true,
      calendarInvitesEnabled: true,
      certificateNumber: "CFI-610394",
      medicalExpiresAt: "2027-04-15",
    },
    {
      id: "usr_103",
      organizationId: "org_default_001",
      fullName: "Alex Rivera",
      email: "alex.student@flightlineos.example",
      phoneE164: "+16085550199",
      role: "student",
      status: "active",
      smsEnabled: true,
      calendarInvitesEnabled: true,
      certificateNumber: "STU-884120",
      medicalExpiresAt: "2028-01-20",
    },
  ],
};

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

function priceCents(tier: PlanTier): number {
  return tier === "starter" ? 9900 : tier === "fleet" ? 34900 : 19900;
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
    monthlyPriceCents: Number(r.monthly_price_cents ?? 19900),
    contactEmail: String(r.contact_email ?? ""),
    createdAt: String(r.created_at ?? new Date().toISOString()),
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

export async function listTeamMembers(organizationId?: string): Promise<UserProfileRecord[]> {
  try {
    const svc = createServiceClient();
    let query = svc
      .from("organization_members")
      .select("id, organization_id, profile_id, role, status, profiles(*)");
    if (organizationId) query = query.eq("organization_id", organizationId);
    const { data, error } = await query;
    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((row) => {
        const r = row as Record<string, unknown>;
        const prof = (r.profiles ?? {}) as Record<string, unknown>;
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
        };
      });
    }
  } catch {}
  const state = readState();
  if (!organizationId) return state.members;
  return state.members.filter((m) => m.organizationId === organizationId);
}

export async function createTeamMember(input: Omit<UserProfileRecord, "id" | "status">): Promise<UserProfileRecord> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.fullName.trim();
  const targetOrgId = input.organizationId || "org_default_001";

  try {
    const svc = createServiceClient();
    const { data: prof, error: profErr } = await svc
      .from("profiles")
      .upsert(
        {
          full_name: cleanName,
          email: cleanEmail,
          phone_e164: input.phoneE164 || null,
          sms_enabled: input.smsEnabled,
          calendar_invites_enabled: input.calendarInvitesEnabled,
          certificate_number: input.certificateNumber || null,
          medical_class: input.medicalClass ?? null,
          medical_expires_at: input.medicalExpiresAt || null,
          medical_doc_path: input.medicalDocUrl ?? null,
          driver_license_expires_at: input.driverLicenseExpiresAt || null,
          driver_license_doc_path: input.driverLicenseDocUrl ?? null,
        },
        { onConflict: "email" }
      )
      .select("id")
      .single();

    if (!profErr && prof) {
      const { data: mem, error: memErr } = await svc
        .from("organization_members")
        .upsert(
          {
            organization_id: targetOrgId,
            profile_id: prof.id,
            role: input.role,
            status: "active",
          },
          { onConflict: "organization_id,profile_id" }
        )
        .select("id")
        .single();
      if (!memErr && mem) {
        return {
          ...input,
          id: String(mem.id),
          status: "active",
          organizationId: targetOrgId,
          fullName: cleanName,
          email: cleanEmail,
        };
      }
    }
  } catch {}

  const record: UserProfileRecord = {
    ...input,
    id: `usr_${crypto.randomBytes(4).toString("hex")}`,
    status: "active",
    organizationId: targetOrgId,
    fullName: cleanName,
    email: cleanEmail,
  };
  const state = readState();
  state.members.unshift(record);
  writeState(state);
  return record;
}

/** Both mutations are scoped to organizationId so one school can never touch another's members. */
export async function toggleMemberStatus(organizationId: string, memberId: string): Promise<void> {
  try {
    const svc = createServiceClient();
    const { data: current } = await svc
      .from("organization_members")
      .select("status")
      .eq("id", memberId)
      .eq("organization_id", organizationId)
      .single();
    if (current) {
      const nextStatus = current.status === "active" ? "suspended" : "active";
      await svc.from("organization_members").update({ status: nextStatus }).eq("id", memberId).eq("organization_id", organizationId);
      return;
    }
  } catch {}
  const state = readState();
  state.members = state.members.map((m) =>
    m.id === memberId && m.organizationId === organizationId
      ? { ...m, status: m.status === "active" ? "suspended" : "active" }
      : m
  );
  writeState(state);
}

export async function removeTeamMember(organizationId: string, memberId: string): Promise<void> {
  try {
    const svc = createServiceClient();
    await svc.from("organization_members").delete().eq("id", memberId).eq("organization_id", organizationId);
  } catch {}
  const state = readState();
  state.members = state.members.filter((m) => !(m.id === memberId && m.organizationId === organizationId));
  writeState(state);
}
