// Client-side draft model shared by the check-in form and the standalone squawk form.
import { uploadSquawkPhoto } from "@/lib/squawks/actions";

export type PhotoStatus = "ready" | "uploading" | "done" | "failed";
export type PhotoItem = { id: string; blob: Blob; previewUrl: string; status: PhotoStatus; error?: string };
export type SquawkDraft = { key: string; description: string; severity: "minor" | "grounding"; photos: PhotoItem[] };

export const newDraft = (): SquawkDraft => ({ key: (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`), description: "", severity: "minor", photos: [] });

/** Upload every not-yet-done photo of one squawk, one request at a time. Reports each state change. */
export async function uploadPhotos(squawkId: string, photos: PhotoItem[], onUpdate: (id: string, patch: Partial<PhotoItem>) => void): Promise<boolean> {
  let allOk = true;
  for (const p of photos) {
    if (p.status === "done") continue;
    onUpdate(p.id, { status: "uploading", error: undefined });
    try {
      const fd = new FormData();
      fd.set("squawkId", squawkId);
      fd.set("photo", p.blob, "photo.jpg");
      const res = await uploadSquawkPhoto(fd);
      if (res.ok) onUpdate(p.id, { status: "done" });
      else { allOk = false; onUpdate(p.id, { status: "failed", error: res.message }); }
    } catch {
      allOk = false;
      onUpdate(p.id, { status: "failed", error: "Upload failed. Check your connection and retry." });
    }
  }
  return allOk;
}
