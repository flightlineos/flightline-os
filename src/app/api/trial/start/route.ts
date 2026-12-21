import { NextResponse } from "next/server";
import { buildSessionCookies, signSession } from "@/lib/session";
import { z } from "zod";
import { env, isDevAuthEnabled } from "@/lib/env";
import { StoreError, createOrganizationClient, createTeamMember, deleteOrganization, isEmailTaken, isUsernameTaken } from "@/lib/saas/store";
import { PasswordSchema, UsernameSchema, hashPassword } from "@/lib/auth/password";
import { ensureSchoolLocation } from "@/lib/saas/location";
import { after } from "next/server";
import { sendWelcomeEmail } from "@/lib/email/account";
import { createServiceClient } from "@/lib/supabase/service";
import { SRC_COOKIE, decodeSource } from "@/lib/founder/source";
import { stripePriceFor } from "@/lib/saas/plan";
import { recordEvent } from "@/lib/founder/events";
import { stripe } from "@/lib/payments/stripe";

const StartTrialSchema = z.object({
  schoolName: z.string().min(2, "Enter your flight school name").max(120),
  homeIcao: z.string().min(3, "Enter a 3-4 character airport code").max(4),
  timezone: z.string().min(3).default("America/Chicago"),
  ownerName: z.string().min(2, "Enter your full name").max(100),
  email: z.string().email("Enter a valid email address"),
  username: UsernameSchema,
  password: PasswordSchema,
  fleet: z.enum(["small", "large"], { message: "Choose how many airplanes you fly" }),
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = StartTrialSchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Please check your details";
      return NextResponse.json({ ok: false, error: msg }, { status: 400 });
    }

    const { schoolName, homeIcao, timezone, ownerName, email, username, password, fleet } = parsed.data;
    const planTier = fleet === "large" ? "pro" : "starter";
    if (process.env.STRIPE_SECRET_KEY && !stripePriceFor(planTier)) {
      // Stripe is live but this plan has no price set up: never start a school without billing.
      await recordEvent("error", "trial signup", `No Stripe price configured for plan ${planTier}`);
      return NextResponse.json({ ok: false, error: "We couldn't start your trial just now. Email support@flightlineos.com and we'll get you set up." }, { status: 503 });
    }
    // Check before creating the organization so a taken username doesn't leave an orphaned school.
    if (await isUsernameTaken(username)) {
      return NextResponse.json({ ok: false, error: "That username is taken. Try another." }, { status: 409 });
    }
    if (await isEmailTaken(email)) {
      return NextResponse.json({ ok: false, error: "That email already has a FlightLine account. Sign in instead." }, { status: 409 });
    }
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
    const welcome = { to: email, name: ownerName, schoolName: org.name, username, role: "admin", isOwner: true };
    try { after(() => sendWelcomeEmail(welcome)); } catch (e) { console.error("[trial/start] could not schedule welcome", e); }

    // Sign the owner in immediately so "Open Dispatch" works with no extra step.
    const sessionCookies = buildSessionCookies(
      await signSession({
        userId: owner.id,
        memberId: owner.id,
        locationId: org.tenantKey,
        appRole: "admin",
        email: owner.email,
        name: owner.fullName,
      }),
      { devInsecure: isDevAuthEnabled() },
    );

    const secretKey = process.env.STRIPE_SECRET_KEY;
    const priceId = stripePriceFor(planTier);
    const baseUrl = env().APP_URL.replace(/\/+$/, "");

    if (!secretKey || !priceId) {
      const preview = NextResponse.json({
        ok: true,
        mode: "preview",
        organizationId: org.id,
        tenantKey: org.tenantKey,
        checkoutUrl: `${baseUrl}/trial?activated=1&school=${encodeURIComponent(org.name)}&icao=${encodeURIComponent(org.homeIcao)}`,
      });
      for (const c of sessionCookies) preview.headers.append("Set-Cookie", c);
      return preview;
    }

    const checkout = await stripe<{ url?: string }>("POST", "checkout/sessions", {
      mode: "subscription",
      success_url: `${baseUrl}/trial?activated=1&school=${encodeURIComponent(org.name)}&icao=${encodeURIComponent(org.homeIcao)}`,
      cancel_url: `${baseUrl}/trial?canceled=1`,
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: { trial_period_days: 30, metadata: { organizationId: org.id, planTier } },
      metadata: { organizationId: org.id, planTier },
    });
    const session = checkout.ok ? checkout.data : null;
    if (!session?.url) {
      return NextResponse.json(
        { ok: false, error: (!checkout.ok && checkout.message) || "Unable to start trial checkout" },
        { status: 502 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      mode: "live",
      organizationId: org.id,
      checkoutUrl: session.url,
    });
    for (const c of sessionCookies) res.headers.append("Set-Cookie", c);
    return res;
  } catch (err) {
    if (err instanceof StoreError && (err.code === "USERNAME_TAKEN" || err.code === "EMAIL_TAKEN")) {
      const msg = err.code === "USERNAME_TAKEN" ? "That username is taken. Try another." : "That email already has a FlightLine account. Sign in instead.";
      return NextResponse.json({ ok: false, error: msg }, { status: 409 });
    }
    console.error("[trial/start] error", err);
    return NextResponse.json({ ok: false, error: "Could not create trial account" }, { status: 500 });
  }
}
