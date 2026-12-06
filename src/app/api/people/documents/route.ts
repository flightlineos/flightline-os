import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

const ALLOWED = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") || "doc").replace(/[^a-z0-9_-]/gi, "");
    if (!(file instanceof File)) return NextResponse.json({ ok: false, message: "No file provided" }, { status: 400 });
    if (!ALLOWED.has(file.type)) return NextResponse.json({ ok: false, message: "Use PDF, JPG, PNG, or WEBP" }, { status: 400 });
    if (file.size > 10 * 1024 * 1024) return NextResponse.json({ ok: false, message: "Max file size is 10 MB" }, { status: 400 });

    const ext = path.extname(file.name).replace(/[^a-z0-9.]/gi, "").slice(0, 8) || ".bin";
    const key = `${kind}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
    const buf = Buffer.from(await file.arrayBuffer());

    try {
      const svc = createServiceClient();
      const { error } = await svc.storage.from("person-documents").upload(key, buf, { contentType: file.type, upsert: false });
      if (!error) {
        const { data: signed } = await svc.storage.from("person-documents").createSignedUrl(key, 60 * 60 * 24 * 365);
        if (signed?.signedUrl) return NextResponse.json({ ok: true, url: signed.signedUrl, name: file.name });
      }
    } catch {}

    const dir = path.join(process.cwd(), "public", "uploads", "person-documents");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, key), buf);
    return NextResponse.json({ ok: true, url: `/uploads/person-documents/${key}`, name: file.name });
  } catch (err) {
    return NextResponse.json({ ok: false, message: err instanceof Error ? err.message : "Upload failed" }, { status: 500 });
  }
}
