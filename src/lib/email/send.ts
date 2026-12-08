import "server-only";

export type EmailAttachment = { filename: string; content: string; contentType?: string };
export type EmailMessage = { to: string; subject: string; html: string; text: string; replyTo?: string; attachments?: EmailAttachment[] };
export type SendResult = { ok: boolean; skipped?: "no_api_key" | "no_recipient"; error?: string };

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/**
 * Sends one email through Resend. Never throws: email is a side effect and must not break the
 * action that triggered it. With no RESEND_API_KEY (local dev, or before setup) it logs and skips.
 */
export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const to = msg.to?.trim();
  if (!to || !EMAIL_RE.test(to)) return { ok: false, skipped: "no_recipient" };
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
        from: process.env.EMAIL_FROM || "FlightLine <no-reply@updates.flightlineos.com>",
        to: [to],
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(msg.replyTo ? { reply_to: msg.replyTo } : {}),
        ...(msg.attachments?.length
          ? { attachments: msg.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString("base64"), content_type: a.contentType })) }
          : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      console.error(`[email] Resend ${res.status}: ${body}`);
      return { ok: false, error: `Resend ${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    console.error("[email] send failed", e);
    return { ok: false, error: e instanceof Error ? e.message : "send failed" };
  }
}
