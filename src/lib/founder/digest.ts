import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { renderEmail } from "@/lib/email/layout";
import { sendEmail } from "@/lib/email/send";
import { appUrl } from "@/lib/email/account";
import { addDays, todayInTz } from "@/lib/dispatch/time";
import { HQ_TZ, loadHq } from "./load";
import { buildTodos } from "./todos";

const TONE = { hot: "Hot lead", warn: "Needs you", info: "FYI" } as const;

/**
 * The founder's morning email: the "Do today" list plus yesterday's numbers. Sent only when something
 * needs attention, so a quiet day means no email. Also prunes health records older than 30 days.
 */
export async function sendFounderDigest(nowMs: number = Date.now()): Promise<{ sent: boolean; items: number; reason?: string }> {
  await createServiceClient().from("system_events").delete().lt("at", new Date(nowMs - 30 * 86_400_000).toISOString())
    .then(({ error }) => { if (error) console.error("[digest] prune failed", error.message); });

  const to = process.env.FOUNDER_EMAIL || process.env.FEEDBACK_NOTIFY_EMAIL;
  if (!to) return { sent: false, items: 0, reason: "no FOUNDER_EMAIL or FEEDBACK_NOTIFY_EMAIL" };
  const d = await loadHq({ nowMs });
  const items = buildTodos(d, nowMs);
  if (items.length === 0) return { sent: false, items: 0, reason: "nothing needs attention" };

  const yesterday = addDays(todayInTz(HQ_TZ, nowMs), -1);
  const y = d.daily.find((x) => x.date === yesterday) ?? { visitors: 0, demos: 0, trials: 0 };
  const hot = items.filter((t) => t.tone === "hot").length;
  const { html, text } = renderEmail({
    preheader: `${items.length} thing${items.length === 1 ? "" : "s"} today · $${Math.round(d.revenue.mrr).toLocaleString("en-US")}/mo`,
    heading: `${items.length} thing${items.length === 1 ? "" : "s"} need${items.length === 1 ? "s" : ""} you today`,
    intro: hot ? `${hot} hot demo lead${hot === 1 ? "" : "s"}: people who checked in a flight in the demo but haven't started a trial.` : "Here's what needs a look. Everything else is running on its own.",
    rows: [
      ...items.slice(0, 15).map((t) => [TONE[t.tone], `${t.text}. ${t.detail}`] as [string, string]),
      ...(items.length > 15 ? [["", `…and ${items.length - 15} more on the dashboard`] as [string, string]] : []),
      ["Revenue", `$${Math.round(d.revenue.mrr).toLocaleString("en-US")}/mo · ${d.revenue.paying} paying · ${d.revenue.trialing} in trial`],
      ["Yesterday", `${y.visitors} visitors · ${y.demos} demos · ${y.trials} trials`],
    ],
    cta: { label: "Open Flightline HQ", url: appUrl("/hq") },
    footer: "Your Flightline founder digest · sent only on days something needs you",
  });
  const r = await sendEmail({ to, subject: `Flightline: ${items.length} thing${items.length === 1 ? "" : "s"} today${hot ? ` (${hot} hot lead${hot === 1 ? "" : "s"})` : ""}`, html, text });
  return { sent: r.ok, items: items.length, ...(r.ok ? {} : { reason: r.error ?? r.skipped }) };
}
