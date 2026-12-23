// One simple, client-safe email layout (tables + inline styles), with a plain-text twin.

export type EmailContent = {
  preheader?: string;
  heading: string;
  intro?: string;
  rows?: [label: string, value: string][];
  lines?: { label: string; amount: string; strike?: boolean }[];
  total?: { label: string; amount: string };
  cta?: { label: string; url: string };
  outro?: string;
  footer: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const COPYRIGHT = () => `© ${new Date().getFullYear()} Flightline OS. All rights reserved.`;

export function renderEmail(c: EmailContent): { html: string; text: string } {
  const td = "padding:6px 0;font-size:14px;color:#334155;";
  const rows = (c.rows ?? []).map(([l, v]) => `<tr><td style="${td}color:#64748b;width:130px;vertical-align:top;">${esc(l)}</td><td style="${td}font-weight:600;color:#0f172a;">${esc(v)}</td></tr>`).join("");
  const lines = (c.lines ?? []).map((l) => `<tr><td style="${td}${l.strike ? "text-decoration:line-through;color:#94a3b8;" : ""}">${esc(l.label)}</td><td style="${td}text-align:right;font-family:Menlo,monospace;${l.strike ? "text-decoration:line-through;color:#94a3b8;" : ""}">${esc(l.amount)}</td></tr>`).join("");
  const total = c.total ? `<tr><td style="padding:10px 0 0;border-top:2px solid #e2e8f0;font-size:15px;font-weight:700;color:#0f172a;">${esc(c.total.label)}</td><td style="padding:10px 0 0;border-top:2px solid #e2e8f0;text-align:right;font-size:15px;font-weight:700;font-family:Menlo,monospace;color:#0f172a;">${esc(c.total.amount)}</td></tr>` : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
${c.preheader ? `<div style="display:none;max-height:0;overflow:hidden;">${esc(c.preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td style="background:#0b111a;padding:16px 24px;color:#ffffff;font-weight:700;letter-spacing:2px;font-size:13px;"><span style="display:inline-block;width:9px;height:9px;background:#10b981;border-radius:2px;margin-right:8px;"></span>FLIGHTLINE</td></tr>
<tr><td style="padding:24px;">
<h1 style="margin:0 0 8px;font-size:20px;color:#0f172a;">${esc(c.heading)}</h1>
${c.intro ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#334155;">${esc(c.intro)}</p>` : ""}
${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px;">${rows}</table>` : ""}
${lines || total ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 12px;">${lines}${total}</table>` : ""}
${c.cta ? `<p style="margin:20px 0;"><a href="${esc(c.cta.url)}" style="display:inline-block;background:#10b981;color:#0b111a;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:10px;">${esc(c.cta.label)}</a></p>` : ""}
${c.outro ? `<p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:#64748b;">${esc(c.outro)}</p>` : ""}
</td></tr>
<tr><td style="padding:14px 24px;background:#f8fafc;font-size:12px;color:#94a3b8;">${esc(c.footer)}<br><span style="font-size:11px;">${esc(COPYRIGHT())}</span></td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    c.heading, "",
    c.intro ?? "",
    ...(c.rows ?? []).map(([l, v]) => `${l}: ${v}`),
    ...(c.lines ?? []).map((l) => `${l.strike ? "[void] " : ""}${l.label}  ${l.amount}`),
    c.total ? `${c.total.label}: ${c.total.amount}` : "",
    c.cta ? `${c.cta.label}: ${c.cta.url}` : "",
    c.outro ?? "", "", "--", c.footer, COPYRIGHT(),
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
  return { html, text };
}

/** "Tue, Dec 8 · 1:57 PM – 3:27 PM CST" in the school's time zone. */
export function fmtWhen(startMs: number, endMs: number, tz: string): string {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(startMs);
  const t = (ms: number, zone = false) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", ...(zone ? { timeZoneName: "short" } : {}) }).format(ms);
  return `${day} · ${t(startMs)} – ${t(endMs, true)}`;
}
