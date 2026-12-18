"use server";

import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { notifyGroundedAircraft } from "@/lib/push/grounded";
import { fail, guard, invalid, scheduleDelivery, STAFF, type ActionResult } from "@/lib/actions/common";
import { mapDbError } from "@/lib/flights/errors";
import { requireRole, requireSession } from "@/lib/session";
import { createTenantSupabaseClient } from "@/lib/supabase/tenant";
import { buildSquawkPath, MAX_PHOTO_BYTES, SQUAWK_BUCKET, sniffImageType } from "./photos";
import { ReportSquawkInput, ResolveSquawkInput, UploadMeta } from "./schemas";
import { isDemoTenant } from "@/lib/demo/tenant";
import { recordEvent } from "@/lib/founder/events";

// ---------------------------------------------------------------------------------------------
/**
 * Upload ONE photo for a squawk. The browser sends a downsized JPEG; we re-check size and magic bytes, build the
 * object key ourselves ({ghl_location_id}/{squawk_id}/{random}.{ext}), upload with the TENANT client (so Storage RLS
 * decides: staff, or the student who reported that squawk shortly before), then record the path on the squawk
 * through attach_squawk_photo(). One file per call keeps each request small.
 */
export async function uploadSquawkPhoto(formData: FormData): Promise<ActionResult<{ path: string; photoCount: number }>> {
  return guard<{ path: string; photoCount: number }>(async () => {
    const meta = UploadMeta.safeParse({ squawkId: formData.get("squawkId") });
    if (!meta.success) return invalid(meta.error);
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) return fail("PHOTO_MISSING", "Choose a photo to upload.");
    if (file.size > MAX_PHOTO_BYTES) return fail("PHOTO_TOO_LARGE", "That photo is too large (5 MB max).");

    if (isDemoTenant((await requireSession()).locationId)) return fail("DEMO", "Photos are turned off in the demo.");
    const { supabase, locationId } = await createTenantSupabaseClient();

    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImageType(bytes);
    if (!kind) return fail("PHOTO_BAD_TYPE", "Only JPEG, PNG or WebP photos can be uploaded.");

    const path = buildSquawkPath(locationId, meta.data.squawkId, kind.ext, randomBytes(9).toString("hex"));
    const up = await supabase.storage.from(SQUAWK_BUCKET).upload(path, bytes, { contentType: kind.mime, upsert: false, cacheControl: "3600" });
    if (up.error) {
      // Storage RLS denial (not your squawk, too late, or already 5 photos) surfaces as an unauthorized/violation error.
      console.warn("[squawk] upload refused", up.error.message);
      return fail("PHOTO_REFUSED", "That photo couldn't be added. A squawk allows 5 photos, added by staff or by the pilot who reported it.");
    }

    const { data, error } = await supabase.rpc("attach_squawk_photo", { p_squawk_id: meta.data.squawkId, p_path: path });
    if (error || !data) {
      await supabase.storage.from(SQUAWK_BUCKET).remove([path]).catch(() => undefined); // staff can; students can't (orphan sweep covers it)
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    return { ok: true, path, photoCount: Number((data as { photo_count: number }).photo_count) };
  });
}

// ---------------------------------------------------------------------------------------------
/** Staff: report a squawk outside a check-in. A grounding squawk grounds the aircraft and queues aircraft.grounded. */
export async function reportSquawk(input: unknown): Promise<ActionResult<{ squawkId: string; aircraftStatus: string; groundedReason: string | null }>> {
  return guard<{ squawkId: string; aircraftStatus: string; groundedReason: string | null }>(async () => {
    const parsed = ReportSquawkInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    await requireSession();
    const { supabase, locationId } = await createTenantSupabaseClient();

    const { data, error } = await supabase.rpc("report_squawk", {
      p_aircraft_id: parsed.data.aircraftId,
      p_description: parsed.data.description,
      p_severity: parsed.data.severity,
      p_reservation_id: parsed.data.reservationId ?? null,
    });
    if (error || !data) {
      const m = mapDbError(error);
      if (m.code === "DB_ERROR") {
        console.error("[squawk] report failed", error?.message);
        await recordEvent("error", "report squawk", error?.message ?? "unknown database error");
      }
      return fail(m.code, m.message);
    }
    const r = data as { squawk_id: string; aircraft_status: string; grounded_reason: string | null };
    if (parsed.data.severity === "grounding") {
      scheduleDelivery(locationId);
      try { after(() => notifyGroundedAircraft(locationId, parsed.data.aircraftId, r.grounded_reason)); } catch (e) { console.error("[push] could not schedule grounded notice", e); }
    }
    return { ok: true, squawkId: r.squawk_id, aircraftStatus: r.aircraft_status, groundedReason: r.grounded_reason };
  });
}

// ---------------------------------------------------------------------------------------------
/** Admin/dispatcher: mark a squawk resolved. This does NOT return a grounded aircraft to service (maintenance does that). */
export async function resolveSquawk(input: unknown): Promise<ActionResult> {
  return guard<object>(async () => {
    const parsed = ResolveSquawkInput.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    await requireRole("admin", "dispatcher");
    const { supabase, locationId } = await createTenantSupabaseClient();
    const { data, error } = await supabase
      .from("squawks")
      .update({ status: "resolved", resolved_at: new Date().toISOString() })
      .eq("id", parsed.data.squawkId)
      .eq("ghl_location_id", locationId)
      .eq("status", "open")
      .select("id")
      .maybeSingle();
    if (error) {
      const m = mapDbError(error);
      return fail(m.code, m.message);
    }
    if (!data) return fail("SQUAWK_NOT_FOUND", "That squawk was not found or is already resolved.");
    return { ok: true };
  });
}
