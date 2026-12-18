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

const StartTrialSchema = z.object({
  schoolName: z.string().min(2, "Enter your flight school name").max(120),
  homeIcao: z.string().min(3, "Enter a 3-4 character airport code").max(4),
  timezone: z.string().min(3).default("America/Chicago"),
  ownerName: z.string().min(2, "Enter your full name").max(100),
  email: z.string().email("Enter a valid email address"),
  username: UsernameSchema,
  password: PasswordSchema,
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = StartTrialSchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Please check your details";
      return NextResponse.json({ ok: false, error: msg }, { status: 400 });
    }

    const { schoolName, homeIcao, timezone, ownerName, email, username, password } = parsed.data;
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
      planTier: "starter",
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
    const priceId = process.env.STRIPE_PRICE_FLAT || process.env.STRIPE_PRICE_STARTER;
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

    const params = new URLSearchParams({
      mode: "subscription",
      success_url: `${baseUrl}/trial?activated=1&school=${encodeURIComponent(org.name)}&icao=${encodeURIComponent(org.homeIcao)}`,
      cancel_url: `${baseUrl}/trial?canceled=1`,
      customer_email: email,
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      "subscription_data[trial_period_days]": "30",
      "subscription_data[metadata][organizationId]": org.id,
      "metadata[organizationId]": org.id,
    });

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    const session = (await stripeRes.json()) as { url?: string; error?: { message?: string } };
    if (!stripeRes.ok || !session.url) {
      return NextResponse.json(
        { ok: false, error: session.error?.message || "Unable to start trial checkout" },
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
