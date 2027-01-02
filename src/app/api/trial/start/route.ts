import { buildSessionCookies, signSession } from "@/lib/session";
import { z } from "zod";
import { env, isDevAuthEnabled } from "@/lib/env";
import { StoreError, createOrganizationClient, createTeamMember, deleteOrganization, isEmailTaken, isUsernameTaken, updateOrganizationSubscription } from "@/lib/saas/store";
import { PasswordSchema, UsernameSchema, hashPassword } from "@/lib/auth/password";
import { ensureSchoolLocation } from "@/lib/saas/location";
import { NextResponse, after, type NextRequest } from "next/server";
import { sendWelcomeEmail } from "@/lib/email/account";
import { createServiceClient } from "@/lib/supabase/service";
import { SRC_COOKIE, decodeSource } from "@/lib/founder/source";
import { stripePriceFor } from "@/lib/saas/plan";
import { errorText, recordEvent } from "@/lib/founder/events";
import { isSameOrigin } from "@/lib/auth/origin";
import { clearFailures, isLockedOut, recordFailure } from "@/lib/auth/rate-limit";
import { authenticate, type ResolvedIdentity } from "@/lib/auth/resolve-identity";
import { createCheckout, loadBillingOrg, syncIfPaid } from "@/lib/saas/subscription";

const StartTrialSchema = z.object({
  schoolName: z.string().min(2, "Enter your flight school name").max(120),
  homeIcao: z.string().min(3, "Enter a 3-4 character airport code").max(4),
  timezone: z.string().min(3).default("America/Chicago"),
  ownerName: z.string().min(2, "Enter your full name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  username: UsernameSchema,
  password: PasswordSchema,
  fleet: z.enum(["small", "large"], { message: "Choose how many airplanes you fly" }),
});

const EMAIL_TAKEN = "That email already has a Flightline account. Sign in to pick up where you left off.";
const no = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

async function withSession(res: NextResponse, who: { memberId: string; userId: string; locationId: string; email?: string; name?: string }): Promise<NextResponse> {
  const token = await signSession({ ...who, appRole: "admin" });
  for (const c of buildSessionCookies(token, { devInsecure: isDevAuthEnabled() })) res.headers.append("Set-Cookie", c);
  return res;
}

/** The same person sending the form again after leaving Stripe: reopen their school's checkout, don't refuse them. */
async function resume(who: ResolvedIdentity, planTier: "starter" | "pro"): Promise<NextResponse> {
  // They may have picked a different fleet size this time.
  if (who.blocked === "unfinished") await updateOrganizationSubscription(who.organizationId, { planTier });
  const org = await loadBillingOrg({ id: who.organizationId });
  if (!org?.block) return no(EMAIL_TAKEN, 409);
  if (org.block === "canceled") return withSession(NextResponse.json({ ok: true, checkoutUrl: "/activate" }), who); // shows the price first
  const paid = await syncIfPaid(org, who.email);
  if (paid === "open") return withSession(NextResponse.json({ ok: true, checkoutUrl: "/dashboard" }), who);
  const checkout = paid === "none" ? await createCheckout(org, org.block, who.email) : null;
  return withSession(NextResponse.json({ ok: true, checkoutUrl: checkout?.ok ? checkout.url : "/activate?error=1" }), who);
}

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return no("Request blocked for security reasons. Reload the page and try again.", 403);
  try {
    const parsed = StartTrialSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return no(parsed.error.issues[0]?.message ?? "Please check your details", 400);

    // At most 8 tries per visitor per 15 minutes (same limiter as sign-in and the demo).
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
    const key = `signup:${ip}`;
    if (await isLockedOut(key)) return no("Too many tries from this connection. Wait 15 minutes and try again.", 429);
    await recordFailure(key);

    const { schoolName, homeIcao, timezone, ownerName, email, username, password, fleet } = parsed.data;
    const planTier = fleet === "large" ? "pro" : "starter";
    const stripeOn = !!process.env.STRIPE_SECRET_KEY;
    if (stripeOn && !stripePriceFor(planTier)) {
      // Stripe is live but this plan has no price set up: never start a school without billing.
      await recordEvent("error", "trial signup", `No Stripe price configured for plan ${planTier}`);
      return no("We couldn't start your trial just now. Email support@flightlineos.com and we'll get you set up.", 503);
    }
    if (await isEmailTaken(email)) {
      // Checking a password here must count against the same lockout as the sign-in page.
      const userKey = `u:${username}`;
      if (await isLockedOut(userKey)) return no(EMAIL_TAKEN, 409);
      const who = await authenticate(username, password);
      if (!who) await recordFailure(userKey);
      else await clearFailures(userKey);
      if (who?.blocked && who.appRole === "admin" && who.email?.toLowerCase() === email) return await resume(who, planTier);
      return no(EMAIL_TAKEN, 409);
    }
    // Check before creating the organization so a taken username doesn't leave an orphaned school.
    if (await isUsernameTaken(username)) return no("That username is taken. Try another.", 409);
    const passwordHash = await hashPassword(password);
    const org = await createOrganizationClient({
      name: schoolName,
      homeIcao,
      timezone,
      planTier,
      subscriptionStatus: "trialing",
      contactEmail: email,
    });
    // Where this school first found us (fails open: never blocks the signup).
    const rawSrc = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${SRC_COOKIE}=`))?.slice(SRC_COOKIE.length + 1);
    const src = decodeSource(rawSrc);
    if (src) {
      const { error: srcErr } = await createServiceClient().from("organizations").update({ source: src.source, campaign: src.campaign }).eq("id", org.id);
      if (srcErr) console.error("[trial] source not saved", srcErr.message);
    }

    let owner: Awaited<ReturnType<typeof createTeamMember>>;
    try {
      owner = await createTeamMember({
        organizationId: org.id,
        fullName: ownerName,
        email,
        phoneE164: "",
        role: "admin",
        smsEnabled: true,
        calendarInvitesEnabled: true,
        certificateNumber: "",
        medicalExpiresAt: "",
        username,
        passwordHash,
      });
    } catch (err) {
      await deleteOrganization(org.id);
      throw err;
    }
    // Aircraft, people and flights attach to this record; a later "Add aircraft" retries if this fails.
    await ensureSchoolLocation(org.tenantKey).catch((e) => console.error("[trial/start] location setup failed", e));
    const who = { userId: owner.id, memberId: owner.id, locationId: org.tenantKey, email: owner.email, name: owner.fullName };

    if (!stripeOn) {
      // Local preview: no billing, so the school opens right away.
      const welcome = { to: email, name: ownerName, schoolName: org.name, username, role: "admin", isOwner: true };
      try { after(() => sendWelcomeEmail(welcome)); } catch (e) { console.error("[trial/start] could not schedule welcome", e); }
      const base = env().APP_URL.replace(/\/+$/, "");
      return withSession(NextResponse.json({
        ok: true, mode: "preview", organizationId: org.id, tenantKey: org.tenantKey,
        checkoutUrl: `${base}/trial?activated=1&school=${encodeURIComponent(org.name)}&icao=${encodeURIComponent(org.homeIcao)}`,
      }), who);
    }

    // Signed in now, but the school stays closed (and the welcome email waits) until checkout is finished.
    const billing = await loadBillingOrg({ id: org.id });
    const checkout = billing ? await createCheckout(billing, "unfinished", email, { isNew: true }) : null;
    // The account exists by now: if Stripe didn't answer, /activate lets them try again.
    return withSession(NextResponse.json({ ok: true, mode: "live", organizationId: org.id, checkoutUrl: checkout?.ok ? checkout.url : "/activate?error=1" }), who);
  } catch (err) {
    if (err instanceof StoreError && err.code === "USERNAME_TAKEN") return no("That username is taken. Try another.", 409);
    if (err instanceof StoreError && err.code === "EMAIL_TAKEN") return no(EMAIL_TAKEN, 409);
    console.error("[trial/start] error", err);
    await recordEvent("error", "trial signup", errorText(err));
    return no("Could not create trial account", 500);
  }
}
