import type { SupabaseClient } from "@supabase/supabase-js";
import { SIGNED_URL_TTL_SECONDS, SQUAWK_BUCKET } from "./photos";

type Row = Record<string, unknown>;
export type SquawkLite = {
  id: string; aircraftId: string; tail: string; description: string; severity: "minor" | "grounding"; status: "open" | "resolved";
  reportedBy: string; createdAtMs: number;
  /** Short-lived signed URLs (the bucket is private). They expire; a page refresh mints new ones. */
  photos: { path: string; url: string }[];
};
export type SquawkBoardData = { timezone: string; viewerRole: "admin" | "dispatcher" | "cfi" | "student"; aircraft: { id: string; tail: string; status: string }[]; squawks: SquawkLite[] };

export async function loadSquawks(supabase: SupabaseClient, locationId: string, viewerRole: SquawkBoardData["viewerRole"]): Promise<SquawkBoardData> {
  const [loc, ac, pe, sq] = await Promise.all([
    supabase.from("locations").select("timezone").eq("ghl_location_id", locationId).maybeSingle(),
    supabase.from("aircraft").select("id, tail_number, status, retired_at").eq("ghl_location_id", locationId).order("tail_number"),
    supabase.from("people").select("ghl_user_id, full_name").eq("ghl_location_id", locationId),
    supabase.from("squawks").select("*").eq("ghl_location_id", locationId).order("created_at", { ascending: false }).limit(200),
  ]);
  for (const [n, r] of [["location", loc], ["aircraft", ac], ["people", pe], ["squawks", sq]] as const) if (r.error) throw new Error(`${n} read failed: ${r.error.message}`);

  const timezone = (loc.data as Row | null)?.timezone ? String((loc.data as Row).timezone) : "America/Chicago";
  const acRows = (ac.data ?? []) as Row[];
  const tailOf = new Map(acRows.map((a) => [String(a.id), String(a.tail_number)])); // removed airplanes too, for old squawks
  const aircraft = acRows.filter((a) => !a.retired_at).map((a) => ({ id: String(a.id), tail: String(a.tail_number), status: String(a.status) }));
  const nameOf = new Map(((pe.data ?? []) as Row[]).map((p) => [String(p.ghl_user_id), String(p.full_name)]));

  const rows = (sq.data ?? []) as Row[];
  const paths = rows.flatMap((r) => (r.photo_paths as string[] | null) ?? []);
  const urlOf = new Map<string, string>();
  if (paths.length) {
    // Signed with the tenant client: Storage RLS must allow SELECT on each object for this user.
    const signed = await supabase.storage.from(SQUAWK_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    for (const s of signed.data ?? []) if (s.path && s.signedUrl && !s.error) urlOf.set(s.path, s.signedUrl);
  }

  const squawks = rows.map((r): SquawkLite => ({
    id: String(r.id), aircraftId: String(r.aircraft_id), tail: tailOf.get(String(r.aircraft_id)) ?? "Unknown",
    description: String(r.description), severity: r.severity as SquawkLite["severity"], status: r.status as SquawkLite["status"],
    reportedBy: nameOf.get(String(r.reported_by)) ?? "Unknown", createdAtMs: Date.parse(String(r.created_at)),
    photos: ((r.photo_paths as string[] | null) ?? []).flatMap((p) => (urlOf.has(p) ? [{ path: p, url: urlOf.get(p)! }] : [])),
  }));
  return { timezone, viewerRole, aircraft, squawks };
}
