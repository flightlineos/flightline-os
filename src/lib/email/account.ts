import "server-only";
import { env } from "@/lib/env";
import { renderEmail } from "./layout";
import { STEP_LABEL, isGuideStep } from "@/lib/demo/guide";
import { sendEmail, type EmailMessage } from "./send";

const appUrl = (path = "/") => `${env().APP_URL.replace(/\/+$/, "")}${path}`;
const ROLE: Record<string, string> = { admin: "an admin", dispatcher: "a dispatcher", cfi: "an instructor", student: "a student" };

/** Sent when someone is added on the People page (or a school is created). Never includes a password. */
type WelcomeInput = { to: string; name: string; schoolName: string; username: string; role: string; isOwner?: boolean; setPasswordUrl?: string | null };

export async function sendWelcomeEmail(p: WelcomeInput) {
  return sendEmail(welcomeEmailMessage(p));
}

/** The welcome email. With setPasswordUrl (bulk import), the button sets a password instead of signing in. */
export function welcomeEmailMessage(p: WelcomeInput): EmailMessage {
  const invite = !p.isOwner && !!p.setPasswordUrl;
  const { html, text } = renderEmail({
    preheader: `Your Flightline sign-in for ${p.schoolName}`,
    heading: p.isOwner ? `Welcome to Flightline, ${p.name.split(" ")[0]}` : `You've been added to ${p.schoolName}`,
    intro: p.isOwner
      ? `${p.schoolName} is set up. Next: add your aircraft, your instructors and students, and your rates.`
      : `${p.schoolName} added you to Flightline as ${ROLE[p.role] ?? "a member"}. Sign in to see your schedule.`,
    rows: [["Username", p.username]],
    cta: invite ? { label: "Set your password", url: p.setPasswordUrl! } : { label: "Sign in", url: appUrl(`/connect?u=${encodeURIComponent(p.username)}`) },
    outro: p.isOwner ? "Have a question? Ask the setup helper on your Dispatch page, or reply to this email."
      : invite ? "Choose a password to finish setting up your account. This link works once and expires in 7 days. After that, use \"Forgot password\" on the sign-in page."
      : "Your school will give you a temporary password. You'll choose your own the first time you sign in.",
    footer: `${p.schoolName} · sent by Flightline`,
  });
  return { to: p.to, subject: p.isOwner ? "Welcome to Flightline" : `You're on ${p.schoolName}'s Flightline`, html, text };
}

export async function sendPasswordResetEmail(p: { to: string; name: string; username: string | null; url: string }) {
  const { html, text } = renderEmail({
    preheader: "Reset your Flightline password",
    heading: "Reset your password",
    intro: `Hi ${p.name.split(" ")[0]}, we got a request to reset your Flightline password${p.username ? ` (username ${p.username})` : ""}.`,
    cta: { label: "Choose a new password", url: p.url },
    outro: "This link works once and expires in 1 hour. If you didn't ask for this, ignore this email; your password stays the same.",
    footer: "Flightline",
  });
  return sendEmail({ to: p.to, subject: "Reset your Flightline password", html, text });
}

/** To the Flightline team (FEEDBACK_NOTIFY_EMAIL) when a school sends feedback. */
export async function sendFeedbackAlert(f: { category: string; message: string; schoolName: string | null; userName: string | null; role: string; page: string | null }) {
  const to = process.env.FEEDBACK_NOTIFY_EMAIL;
  if (!to) return;
  const label = f.category === "problem" ? "Problem" : f.category === "praise" ? "Praise" : "Idea";
  const { html, text } = renderEmail({
    preheader: f.message.slice(0, 90),
    heading: `New feedback: ${label}`,
    intro: f.message,
    rows: [["School", f.schoolName ?? "Unknown"], ["From", `${f.userName ?? "Unknown"} (${f.role})`], ["Page", f.page ?? "-"]],
    cta: { label: "Open Flightline", url: appUrl("/") },
    footer: "Flightline feedback · see all in Supabase → feedback",
  });
  return sendEmail({ to, subject: `[Flightline feedback] ${label} from ${f.schoolName ?? "a school"}`, html, text });
}

/** To the Flightline team (FEEDBACK_NOTIFY_EMAIL) when someone opens the live demo. */
export async function sendDemoLeadAlert(firstName: string, email: string) {
  const to = process.env.FEEDBACK_NOTIFY_EMAIL;
  if (!to) return;
  const { html, text } = renderEmail({
    preheader: `${firstName} (${email}) is trying the demo`,
    heading: `${firstName} opened the demo`,
    intro: "Someone just opened the live demo. A short personal note in the next day or two is a good time to reach out.",
    rows: [["First name", firstName], ["Email", email]],
    cta: { label: "Open Flightline", url: appUrl("/") },
    footer: "Flightline demo signups · see all in Supabase → demo_leads",
  });
  return sendEmail({ to, subject: `[Flightline demo] ${firstName} · ${email}`, html, text, replyTo: email });
}

/** To the Flightline team when a demo visitor checks in a flight (they've seen the main thing Flightline does). */
export async function sendDemoHotLeadAlert(firstName: string, email: string, steps: string[]) {
  const to = process.env.FEEDBACK_NOTIFY_EMAIL;
  if (!to) return;
  const done = steps.filter(isGuideStep).map((s) => STEP_LABEL[s]);
  const { html, text } = renderEmail({
    preheader: `${firstName} checked in a flight in the demo`,
    heading: `Hot lead: ${firstName} checked in a flight`,
    intro: `${firstName} saw automatic billing in the live demo. That's the moment Flightline sells itself, so it's a good time for a short personal note.`,
    rows: [["First name", firstName], ["Email", email], ["In the demo so far", done.join(", ") || "-"]],
    cta: { label: "Open Flightline", url: appUrl("/") },
    footer: "Flightline demo signups · see all in Supabase → demo_leads",
  });
  return sendEmail({ to, subject: `[Flightline demo] Hot lead: ${firstName} checked in a flight · ${email}`, html, text, replyTo: email });
}

export { appUrl };
