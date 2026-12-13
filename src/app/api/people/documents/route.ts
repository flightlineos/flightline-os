import { NextResponse, type NextRequest } from "next/server";
import crypto from "node:crypto";
import { isSameOrigin } from "@/lib/auth/origin";
import { sniffImageType } from "@/lib/squawks/photos";
import { PERSON_DOCS_BUCKET } from "@/lib/people/documents";
import { readSession } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/service";
import { isDemoTenant } from "@/lib/demo/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 10 * 1024 * 1024;
const KINDS = new Set(["medical", "license"]);

/** Identify the file by its bytes; the browser-supplied type and name are never trusted. */
function sniff(b: Uint8Array): { ext: string; mime: string } | null {
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return { ext: "pdf", mime: "application/pdf" };
  return sniffImageType(b);
}

/**
 * Uploads a medical or driver's-license document for the People page. Admins/dispatchers only.
 * Files go to a private bucket under {tenant}/{kind}/; the response is the storage path, and the
 * People page signs short-lived view links for it on each load.
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ ok: false, message: "Request blocked" }, { status: 403 });
  const session = await readSession();
  if (!session) return NextResponse.json({ ok: false, message: "Please sign in again." }, { status: 401 });
  if (session.appRole !== "admin" && session.appRole !== "dispatcher") {
    return NextResponse.json({ ok: false, message: "You don't have permission to do that." }, { status: 403 });
  }

  if (isDemoTenant(session.locationId)) return NextResponse.json({ ok: false, message: "Document uploads are turned off in the demo." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const kind = String(form?.get("kind") ?? "");
  if (!(file instanceof File)) return NextResponse.json({ ok: false, message: "No file provided" }, { status: 400 });
  if (!KINDS.has(kind)) return NextResponse.json({ ok: false, message: "Unknown document type" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ ok: false, message: "Max file size is 10 MB" }, { status: 400 });

  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniff(buf);
  if (!type) return NextResponse.json({ ok: false, message: "Use PDF, JPG, PNG, or WEBP" }, { status: 400 });

  const path = `${session.locationId}/${kind}/${crypto.randomUUID()}.${type.ext}`;
  try {
    const { error } = await createServiceClient()
      .storage.from(PERSON_DOCS_BUCKET)
      .upload(path, buf, { contentType: type.mime, upsert: false });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("[people/documents] upload failed", e);
    return NextResponse.json({ ok: false, message: "Upload failed. Try again in a moment." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, path, name: file.name.slice(0, 200) });
}
