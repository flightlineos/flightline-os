// Browser-only. Downsizes a camera photo to a JPEG (max edge 1600 px) so uploads are small and fast on a
// flight-line connection. Re-encoding through a canvas also drops EXIF, including GPS coordinates.
import { fitWithin, MAX_EDGE_PX } from "@/lib/squawks/photos";

export async function compressImage(file: File, maxEdge: number = MAX_EDGE_PX, quality = 0.8): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { width, height } = fitWithin(bmp.width, bmp.height, maxEdge);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(bmp, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) throw new Error("Could not compress the photo");
    return blob;
  } finally {
    bmp.close?.();
  }
}
