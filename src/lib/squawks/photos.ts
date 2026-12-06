// Pure helpers for squawk photos (no server/client APIs) so they can be unit-tested and shared.
export const SQUAWK_BUCKET = "squawk-photos";
export const MAX_PHOTOS_PER_SQUAWK = 5;
/** Server-side cap on one upload. The browser downsizes first, so real uploads are ~200-600 KB. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const SIGNED_URL_TTL_SECONDS = 300;
export const MAX_EDGE_PX = 1600;

export type ImageKind = { ext: "jpg" | "png" | "webp"; mime: "image/jpeg" | "image/png" | "image/webp" };

/** Identify the file by its bytes. The client-supplied type and file name are never trusted. */
export function sniffImageType(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return { ext: "png", mime: "image/png" };
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return { ext: "webp", mime: "image/webp" };
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** {ghl_location_id}/{squawk_id}/{filename}: the file name is generated here, never taken from the client. */
export function buildSquawkPath(locationId: string, squawkId: string, ext: ImageKind["ext"], uniq: string): string {
  if (!locationId || locationId.includes("/")) throw new Error("bad location id");
  if (!UUID.test(squawkId)) throw new Error("bad squawk id");
  if (!/^[a-z0-9]{6,40}$/.test(uniq)) throw new Error("bad file token");
  return `${locationId}/${squawkId}/${uniq}.${ext}`;
}

/** Mirrors fl_squawk_path_ok() plus tenant and squawk binding. */
export function isOwnSquawkPath(path: string, locationId: string, squawkId: string): boolean {
  const m = /^([^/]+)\/([0-9a-f-]{36})\/([A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(?:jpg|jpeg|png|webp))$/.exec(path);
  return !!m && m[1] === locationId && m[2] === squawkId && UUID.test(m[2]);
}

/** Scale to fit within maxEdge, never upscale. Used by the browser-side compressor. */
export function fitWithin(w: number, h: number, maxEdge: number = MAX_EDGE_PX): { width: number; height: number } {
  if (!(w > 0) || !(h > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}
