import "server-only";
import { errorText, recordEvent } from "@/lib/founder/events";

/** `content` is text (e.g. a calendar file); binary files (uploads) pass `contentBase64` instead. */
export type EmailAttachment = { filename: string; content?: string; contentBase64?: string; contentType?: string };
export type EmailMessage = { to: string; subject: string; html: string; text: string; replyTo?: string; attachments?: EmailAttachment[] };
export type SendResult = { ok: boolean; skipped?: "no_api_key" | "no_recipient"; error?: string };

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/**
 * Sends one email through Resend. Never throws: email is a side effect and must not break the
 * action that triggered it. With no RESEND_API_KEY (local dev, or before setup) it logs and skips.
 */
export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const to = msg.to?.trim();
  if (!to || !EMAIL_RE.test(to) || to.toLowerCase().endsWith(".invalid")) return { ok: false, skipped: "no_recipient" };
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.info(`[email] skipped (no RESEND_API_KEY): "${msg.subject}"`);
    return { ok: false, skipped: "no_api_key" };
  }
  try {
    // RESEND_API_URL exists only so tests can capture messages locally; production uses the default.
    const res = await fetch(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Flightline <no-reply@updates.flightlineos.com>",
        to: [to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
        ...(msg.attachments?.length
          ? { attachments: msg.attachments.map((a) => ({ filename: a.filename, content: a.contentBase64 ?? Buffer.from(a.content ?? "").toString("base64"), content_type: a.contentType })) }
          : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      console.error(`[email] Resend ${res.status}: ${body}`);
      await recordEvent("email_failed", "email", `Resend ${res.status} · "${msg.subject}" · ${body}`);
      return { ok: false, error: `Resend ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    console.error("[email] send failed", e);
    await recordEvent("email_failed", "email", `"${msg.subject}" · ${errorText(e)}`);
    return { ok: false, error: e instanceof Error ? e.message : "send failed" };
  }
}

/**
 * Many emails in one request (Resend's batch endpoint, up to 100 per call), so a bulk import
 * doesn't trip the per-second rate limit. No attachments. Never throws. Returns how many were accepted.
 */
export async function sendEmailBatch(msgs: EmailMessage[]): Promise<number> {
  const valid = msgs.filter((m) => m.to && EMAIL_RE.test(m.to.trim()) && !m.to.trim().toLowerCase().endsWith(".invalid"));
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || valid.length === 0) {
    if (!apiKey && valid.length) console.info(`[email] skipped batch of ${valid.length} (no RESEND_API_KEY)`);
    return 0;
  }
  const base = process.env.RESEND_API_URL || "https://api.resend.com/emails";
  let sent = 0;
  for (let i = 0; i < valid.length; i += 100) {
    const chunk = valid.slice(i, i + 100);
    try {
      const res = await fetch(`${base.replace(/\/+$/, "")}/batch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(chunk.map((m) => ({
          from: process.env.EMAIL_FROM || "Flightline <no-reply@updates.flightlineos.com>",
          to: [m.to.trim()], subject: m.subject, html: m.html, text: m.text,
          ...(m.replyTo ? { reply_to: m.replyTo } : {}),
        }))),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) sent += chunk.length;
      else {
        const body = (await res.text()).slice(0, 300);
        console.error(`[email] Resend batch ${res.status}: ${body}`);
        await recordEvent("email_failed", "email batch", `Resend ${res.status} · ${chunk.length} emails · ${body}`);
      }
    } catch (e) {
      console.error("[email] batch send failed", e);
      await recordEvent("email_failed", "email batch", `${chunk.length} emails · ${errorText(e)}`);
    }
    if (i + 100 < valid.length) await new Promise((r) => setTimeout(r, 600)); // stay under 2 requests/second
  }
  return sent;
}
