"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, RotateCcw, X } from "lucide-react";
import { compressImage } from "@/lib/photos/compress";
import { MAX_PHOTOS_PER_SQUAWK } from "@/lib/squawks/photos";
import type { PhotoItem } from "./drafts";

type Props = {
  photos: PhotoItem[];
  onChange: (next: PhotoItem[]) => void;
  onRetry?: () => void;
  /** After the squawk exists, photos are uploaded; before that they can still be removed. */
  locked?: boolean;
};

export default function PhotoPicker({ photos, onChange, onRetry, locked }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const room = MAX_PHOTOS_PER_SQUAWK - photos.length;

  async function pick(files: FileList | null) {
    if (!files || files.length === 0) return;
    setErr(null);
    setBusy(true);
    const added: PhotoItem[] = [];
    try {
      for (const f of Array.from(files).slice(0, room)) {
        try {
          const blob = await compressImage(f);
          added.push({ id: Math.random().toString(36).slice(2), blob, previewUrl: URL.createObjectURL(blob), status: "ready" });
        } catch {
          setErr("One photo couldn't be read. Try taking it again.");
        }
      }
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
    if (added.length) onChange([...photos, ...added]);
  }

  function remove(id: string) {
    const p = photos.find((x) => x.id === id);
    if (p) URL.revokeObjectURL(p.previewUrl);
    onChange(photos.filter((x) => x.id !== id));
  }

  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <li key={p.id} className="relative h-20 w-20 overflow-hidden rounded-lg border border-line bg-panel-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.previewUrl} alt="Squawk photo preview" className="h-full w-full object-cover" />
            {p.status === "uploading" && <span className="absolute inset-0 flex items-center justify-center bg-canvas/70"><Loader2 className="h-6 w-6 animate-spin" aria-label="Uploading" /></span>}
            {p.status === "done" && <span className="absolute inset-x-0 bottom-0 bg-emerald-600 text-center text-[10px] font-bold text-white">UPLOADED</span>}
            {p.status === "failed" && <span className="absolute inset-x-0 bottom-0 bg-red-600 text-center text-[10px] font-bold text-white">FAILED</span>}
            {!locked && (
              <button type="button" onClick={() => remove(p.id)} aria-label="Remove photo" className="absolute right-0 top-0 inline-flex h-8 w-8 items-center justify-center rounded-bl-xl bg-black/70 text-canvas">
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>

      {photos.some((p) => p.status === "failed") && (
        <div role="alert" className="mt-2 text-sm text-red-300">
          {photos.find((p) => p.status === "failed")?.error}
          {onRetry && <button type="button" onClick={onRetry} className="ml-2 inline-flex min-h-[48px] items-center gap-1 rounded-lg border border-red-500/40 bg-panel px-3 font-semibold"><RotateCcw className="h-4 w-4" aria-hidden /> Retry upload</button>}
        </div>
      )}

      {!locked && room > 0 && (
        <>
          <input ref={input} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => void pick(e.target.files)} />
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="mt-2 inline-flex min-h-[48px] items-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold hover:bg-white/5 disabled:opacity-60">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />} Add photo{photos.length ? "" : "s"} <span className="font-normal text-ink-3">({photos.length}/{MAX_PHOTOS_PER_SQUAWK})</span>
          </button>
        </>
      )}
      {err && <p role="alert" className="mt-1 text-sm text-red-300">{err}</p>}
    </div>
  );
}
