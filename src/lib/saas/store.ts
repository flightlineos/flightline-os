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

function readState(): SaasState {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
      fs.writeFileSync(STORE_PATH, JSON.stringify(DEFAULT_STATE, null, 2));
      return structuredClone(DEFAULT_STATE);
    }
    return JSON.parse(fs.readFileSync(STORE_PATH, "utf8")) as SaasState;
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function writeState(state: SaasState): void {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2));
}

function priceCents(tier: PlanTier): number {
  return tier === "starter" ? 9900 : tier === "fleet" ? 34900 : 19900;
}

export async function listOrganizations(): Promise<SaasOrganization[]> {
  try {
    const svc = createServiceClient();
    const { data, error } = await svc.from("organizations").select("*").order("created_at", { ascending: false });
    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((r) => ({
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
      }));
    }
  } catch {}
  return readState().organizations;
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
  const created: SaasOrganization = {
    id: `org_${crypto.randomUUID()}`,
    tenantKey: `org_${slugBase}_${crypto.randomBytes(2).toString("hex")}`,
    name: cleanName,
    homeIcao: cleanIcao,
    timezone: input.timezone.trim() || "America/Chicago",
    planTier: input.planTier,
    subscriptionStatus: input.subscriptionStatus,
    monthlyPriceCents: priceCents(input.planTier),
    contactEmail: input.contactEmail.trim(),
    createdAt: new Date().toISOString(),
  };
  try {
    const svc = createServiceClient();
    const { data, error } = await svc
      .from("organizations")
      .insert({
        tenant_key: created.tenantKey,
        name: created.name,
        home_icao: created.homeIcao,
        timezone: created.timezone,
        plan_tier: created.planTier,
        subscription_status: created.subscriptionStatus,
        monthly_price_cents: created.monthlyPriceCents,
        contact_email: created.contactEmail || null,
      })
      .select("*")
      .single();
    if (!error && data) return { ...created, id: String(data.id) };
  } catch {}
  const state = readState();
  state.organizations.unshift(created);
  writeState(state);
  return created;
}

export async function updateOrganizationSubscription(
  orgId: string,
  patch: { planTier?: PlanTier; subscriptionStatus?: SubscriptionStatus }
): Promise<void> {
  try {
    const svc = createServiceClient();
    const upd: Record<string, unknown> = {};
    if (patch.planTier) {
      upd.plan_tier = patch.planTier;
      upd.monthly_price_cents = priceCents(patch.planTier);
    }
    if (patch.subscriptionStatus) upd.subscription_status = patch.subscriptionStatus;
    if (Object.keys(upd).length > 0) await svc.from("organizations").update(upd).eq("id", orgId);
  } catch {}
  const state = readState();
  state.organizations = state.organizations.map((o) =>
    o.id !== orgId
      ? o
      : {
          ...o,
          planTier: patch.planTier ?? o.planTier,
          monthlyPriceCents: patch.planTier ? priceCents(patch.planTier) : o.monthlyPriceCents,
          subscriptionStatus: patch.subscriptionStatus ?? o.subscriptionStatus,
        }
  );
  writeState(state);
}

export async function listTeamMembers(organizationId?: string): Promise<UserProfileRecord[]> {
  const state = readState();
  if (!organizationId) return state.members;
  const filtered = state.members.filter((m) => m.organizationId === organizationId);
  return filtered.length > 0 || state.members.length === 0 ? filtered : state.members;
}

export async function createTeamMember(input: Omit<UserProfileRecord, "id" | "status">): Promise<UserProfileRecord> {
  const record: UserProfileRecord = {
    ...input,
    id: `usr_${crypto.randomBytes(4).toString("hex")}`,
    status: "active",
    organizationId: input.organizationId || "org_default_001",
    fullName: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
  };
  const state = readState();
  state.members.unshift(record);
  writeState(state);
  return record;
}

export async function toggleMemberStatus(memberId: string): Promise<void> {
  const state = readState();
  state.members = state.members.map((m) =>
    m.id === memberId ? { ...m, status: m.status === "active" ? "suspended" : "active" } : m
  );
  writeState(state);
}

export async function removeTeamMember(memberId: string): Promise<void> {
  const state = readState();
  state.members = state.members.filter((m) => m.id !== memberId);
  writeState(state);
}
