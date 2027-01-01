import Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { isSameOrigin } from "@/lib/auth/origin";
import { isDemoTenant } from "@/lib/demo/tenant";
import { errorText, recordEvent } from "@/lib/founder/events";
import { readSession } from "@/lib/session";
import { loadSetupSteps } from "@/lib/setup/checklist";
import { HELPER_INSTRUCTIONS, cleanMessages, describeSnapshot } from "@/lib/setup/helper/knowledge";
import { helperEnabled, loadHelperSnapshot, takeQuestion } from "@/lib/setup/helper/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SUPPORT = "Please email support@flightlineos.com and a person will help.";
const fail = (status: number, message: string) => NextResponse.json({ message }, { status });

/**
 * One question to the setup helper, answered as a stream of JSON lines: {text} pieces, then {done} or {error}.
 * School admins only. The model gets setup gaps and tail numbers, has no tools, and can't change anything.
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return fail(403, "Not allowed.");
  const session = await readSession();
  if (!session) return fail(401, "Please sign in again.");
  if (session.appRole !== "admin" || isDemoTenant(session.locationId)) return fail(403, "The setup helper is for school admins.");
  if (!helperEnabled()) return fail(503, `The setup helper isn't available right now. ${SUPPORT}`);
  const messages = cleanMessages(((await req.json().catch(() => null)) as { messages?: unknown } | null)?.messages);
  if (!messages) return fail(400, "Please type a question of up to 1,000 characters.");

  let setup: string;
  try {
    const snapshot = await loadHelperSnapshot(session.locationId, await loadSetupSteps(session.locationId));
    const allowed = await takeQuestion(session.locationId);
    if (allowed !== "ok") {
      if (allowed === "total") await recordEvent("error", "setup-helper", "Daily question limit reached for all schools");
      return fail(429, `The setup helper has reached its limit for today. ${SUPPORT}`);
    }
    setup = describeSnapshot(snapshot);
  } catch (e) {
    await recordEvent("error", "setup-helper", errorText(e));
    return fail(503, `The setup helper isn't available right now. ${SUPPORT}`);
  }

  const client = new Anthropic({ maxRetries: 1, timeout: 50_000 });
  const stream = client.beta.messages.stream({
    model: "claude-opus-5-6",
    max_tokens: 4000,
    output_config: { effort: "low" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [
      { type: "text", text: HELPER_INSTRUCTIONS, cache_control: { type: "ephemeral" } },
      { type: "text", text: setup },
    ],
    messages,
  }, { signal: req.signal });

  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (o: object) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        let any = false;
        for await (const e of stream) {
          if (e.type === "content_block_delta" && e.delta.type === "text_delta" && e.delta.text) { any = true; send({ text: e.delta.text }); }
        }
        const { stop_reason } = await stream.finalMessage();
        if (stop_reason === "refusal" || !any) send({ error: `I can't help with that one. ${SUPPORT}` });
        else if (stop_reason === "max_tokens") send({ error: `That answer got cut off. Try a shorter question, or email support@flightlineos.com.` });
        else send({ done: true });
      } catch (e) {
        if (req.signal.aborted) return;
        console.error("[setup-helper]", errorText(e));
        await recordEvent("error", "setup-helper", errorText(e));
        try { send({ error: `I couldn't answer just now. Try again in a minute, or email support@flightlineos.com.` }); } catch {}
      } finally {
        try { controller.close(); } catch {}
      }
    },
    cancel() { stream.abort(); },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
