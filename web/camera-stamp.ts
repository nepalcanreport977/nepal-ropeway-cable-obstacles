import { buildStampLine, type PhotoStampMeta } from "./stamp-format.js";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MiB
export const MAX_OUTPUT_WIDTH_PX = 1600;

export interface StampedPhotoResult {
  blob: Blob;
  mimeType: "image/webp" | "image/jpeg";
  extension: "webp" | "jpg";
  sha256: string;
  stampLine: string;
  width: number;
  height: number;
  sizeBytes: number;
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), mime, quality);
  });
}

async function encodeCompactPhotoBlob(
  canvas: HTMLCanvasElement
): Promise<{ blob: Blob; mimeType: "image/webp" | "image/jpeg"; extension: "webp" | "jpg" }> {
  const webp = await canvasToBlob(canvas, "image/webp", 0.82);
  if (webp && webp.type === "image/webp" && webp.size > 0) {
    return { blob: webp, mimeType: "image/webp", extension: "webp" };
  }
  const jpeg = await canvasToBlob(canvas, "image/jpeg", 0.84);
  if (jpeg && jpeg.size > 0) {
    return { blob: jpeg, mimeType: "image/jpeg", extension: "jpg" };
  }
  throw new Error("Browser failed to encode WebP or JPEG photo.");
}

function bytesToHex(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let hex = "";
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i]!.toString(16).padStart(2, "0");
  }
  return hex;
}

async function decodeImage(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close()
    };
  }

  // Fallback for older browsers without createImageBitmap
  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not decode image file."));
      img.src = objectUrl;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl)
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Re-encodes a captured cable photograph onto an HTML5 canvas, appending a dark
 * footer strip BELOW the image pixels so tower anchors and winches stay
 * unobstructed. Exporting a fresh JPEG also strips hidden personal device EXIF
 * metadata (phone model, serial, etc.) while keeping coordinates visible across
 * apps like WhatsApp or Viber that strip EXIF.
 */
export async function stampPhotoWithCoordinates(
  file: File,
  meta: PhotoStampMeta
): Promise<StampedPhotoResult> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select or capture a valid image file.");
  }
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    throw new Error("Image must be non-empty and under 20 MiB.");
  }

  const decoded = await decodeImage(file);
  try {
    const scale = Math.min(1, MAX_OUTPUT_WIDTH_PX / Math.max(1, decoded.width));
    const drawW = Math.max(320, Math.round(decoded.width * scale));
    const drawH = Math.max(240, Math.round(decoded.height * scale));

    const fontSize = Math.max(13, Math.round(drawW * 0.021));
    const subFontSize = Math.max(11, Math.round(fontSize * 0.78));
    const stripHeight = Math.round(fontSize * 3.1);

    const canvas = document.createElement("canvas");
    canvas.width = drawW;
    canvas.height = drawH + stripHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is unavailable in this browser.");
    }

    // Draw photo at full top region (no text overlapping photo pixels)
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    decoded.draw(ctx, drawW, drawH);

    // Subtle divider line between photo and footer strip
    ctx.fillStyle = "#d97706";
    ctx.fillRect(0, drawH, drawW, 2);

    const stampLine = buildStampLine(meta);
    const padX = Math.max(12, Math.round(drawW * 0.018));

    ctx.fillStyle = "#f9fafb";
    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textBaseline = "top";
    ctx.fillText(stampLine, padX, drawH + Math.round(stripHeight * 0.18), drawW - padX * 2);

    ctx.fillStyle = "#9ca3af";
    ctx.font = `400 ${subFontSize}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
    ctx.fillText(
      "Nepal Can Report • NRCO Field Intake • Pixel-stamped at capture • Device EXIF stripped • Provisional until moderator review",
      padX,
      drawH + Math.round(stripHeight * 0.60),
      drawW - padX * 2
    );

    const { blob, mimeType, extension } = await encodeCompactPhotoBlob(canvas);

    if (!globalThis.crypto?.subtle) {
      throw new Error(
        "Web Crypto SHA-256 requires a secure origin (HTTPS such as GitHub Pages, or localhost)."
      );
    }
    const buf = await blob.arrayBuffer();
    const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
    const sha256 = bytesToHex(digest);

    return {
      blob,
      mimeType,
      extension,
      sha256,
      stampLine,
      width: canvas.width,
      height: canvas.height,
      sizeBytes: blob.size
    };
  } finally {
    decoded.cleanup();
  }
}
