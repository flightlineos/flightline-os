import "server-only";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/service";
import { applyAttemptLimit, backoffSeconds, classifyStatus, validateWebhookUrl, type Outcome } from "./policy";

type OutboxRow = {
  id: string;
  ghl_location_id: string;
  event_type: string;
  idempotency_key: string;
  payload: unknown;
  attempts: number;
  created_at: string;
};

export type DeliverSummary = { claimed: number; sent: number; retry: number; failed: number };

const TIMEOUT_MS = 10_000;

async function post(url: string, row: OutboxRow): Promise<Outcome> {
  try {
    const res = await fetch(url, {
      method: "POST",
      redirect: "manual", // never follow a redirect to somewhere the allowlist didn't approve
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "content-type": "application/json",
        "user-agent": "FlightLineOS/1.0",
        "x-flightline-event": row.event_type,
        "x-flightline-event-id": row.id,
        "x-flightline-idempotency-key": row.idempotency_key,
      },
      body: JSON.stringify({
        id: row.id,
        event: row.event_type,
        idempotency_key: row.idempotency_key,
        occurred_at: row.created_at,
        attempt: row.attempts,
        location_id: row.ghl_location_id,
        data: row.payload,
      }),
    });
    await res.body?.cancel().catch(() => undefined);
    return classifyStatus(res.status);
  } catch (e) {
    return { kind: "retry", error: e instanceof Error ? e.name + ": " + e.message.slice(0, 120) : "network error" };
  }
}

/**
 * Claims due events (lease-based, safe under concurrent drainers) and POSTs them to each row's OWN
 * location webhook. Uses the service-role client, so every update is scoped by the row's
 * ghl_location_id. Events for one location are sent in order; locations run in parallel.
 * Never throws for delivery problems (they are recorded on the row).
 */
export async function deliverPending(opts: { locationId?: string; ids?: string[]; limit?: number } = {}): Promise<DeliverSummary> {
  const sb = createServiceClient();
  const summary: DeliverSummary = { claimed: 0, sent: 0, retry: 0, failed: 0 };

  const claim = await sb.rpc("claim_webhook_outbox", {
    p_limit: opts.limit ?? 25,
    p_location: opts.locationId ?? null,
    p_ids: opts.ids ?? null,
  });
  if (claim.error) {
    console.error("[outbox] claim failed", claim.error.message);
    return summary;
  }
  const rows = ((claim.data ?? []) as OutboxRow[]).sort((a, b) => a.created_at.localeCompare(b.created_at));
  summary.claimed = rows.length;
  if (rows.length === 0) return summary;

  const byLoc = new Map<string, OutboxRow[]>();
  for (const r of rows) byLoc.set(r.ghl_location_id, [...(byLoc.get(r.ghl_location_id) ?? []), r]);

  const extraHosts = env().GHL_WEBHOOK_HOSTS.split(/\s+/).filter(Boolean);

  await Promise.all(
    [...byLoc.entries()].map(async ([locationId, locRows]) => {
      const loc = await sb.from("locations").select("ghl_webhook_url").eq("ghl_location_id", locationId).maybeSingle();
      const configured = (loc.data as { ghl_webhook_url: string | null } | null)?.ghl_webhook_url ?? null;

      for (const row of locRows) {
        let outcome: Outcome;
        if (!configured) {
          outcome = { kind: "failed", error: "NO_WEBHOOK_URL: configure the GHL webhook URL, then retry failed events" };
        } else {
          const check = validateWebhookUrl(configured, extraHosts);
          outcome = check.ok ? applyAttemptLimit(await post(check.url, row), row.attempts) : { kind: "failed", error: `INVALID_WEBHOOK_URL: ${check.reason}` };
        }

        const patch =
          outcome.kind === "sent"
            ? { status: "sent", sent_at: new Date().toISOString(), last_error: null }
            : outcome.kind === "failed"
              ? { status: "failed", last_error: outcome.error }
              : { next_attempt_at: new Date(Date.now() + backoffSeconds(row.attempts) * 1000).toISOString(), last_error: outcome.error };

        const up = await sb.from("webhook_outbox").update(patch).eq("id", row.id).eq("ghl_location_id", row.ghl_location_id);
        if (up.error) console.error("[outbox] status update failed", row.id, up.error.message);
        summary[outcome.kind === "sent" ? "sent" : outcome.kind === "retry" ? "retry" : "failed"] += 1;
      }
    }),
  );
  return summary;
}
