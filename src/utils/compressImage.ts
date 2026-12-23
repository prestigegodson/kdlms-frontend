/** The longest edge a compressed photo keeps - plenty to read a bank slip or transfer screenshot. */
export const MAX_IMAGE_EDGE = 2000;

/** Below the backend's 2 MB image cap (PaymentAttachmentPolicy) with headroom for multipart overhead. */
export const TARGET_IMAGE_BYTES = 1.8 * 1024 * 1024;

const QUALITY_STEPS = [0.82, 0.74, 0.66, 0.6];

/** A photo the browser couldn't turn into a small-enough JPEG - `message` is safe to show the user. */
export class CompressImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompressImageError";
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

function jpegName(name: string): string {
  const stem = name.replace(/\.[^.]+$/, "") || "photo";
  return `${stem}.jpg`;
}

/** Steps the quality down until the JPEG is under `targetBytes`; the smallest one made if none is. */
export async function canvasToJpeg(
  canvas: HTMLCanvasElement,
  targetBytes: number,
): Promise<Blob | null> {
  let smallest: Blob | null = null;
  for (const quality of QUALITY_STEPS) {
    const blob = await canvasToBlob(canvas, quality);
    if (blob && blob.size < targetBytes) return blob;
    smallest = blob ?? smallest;
  }
  return smallest;
}

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The image couldn't be decoded"));
    };
    image.src = url;
  });
}

/** iOS 12 has no `createImageBitmap`, and early Chrome versions refuse its `from-image` option. */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return loadImage(file);
  }
}

interface CompressImageOptions {
  maxEdge?: number;
  targetBytes?: number;
  /** Accept the lowest quality step even when it is still over `targetBytes`. */
  bestEffort?: boolean;
}

/**
 * Re-encodes a phone photo as a JPEG small enough for the fee-payment proof upload (Phase 45H,
 * D14): honours the EXIF orientation, scales the long edge down to {@link MAX_IMAGE_EDGE}, then
 * steps the JPEG quality down until it's under {@link TARGET_IMAGE_BYTES}. The whiteboard passes
 * its own limits. Every photo is
 * re-encoded, even one already small enough - that's also what strips its EXIF metadata (GPS
 * location included) before it leaves the device.
 *
 * Throws {@link CompressImageError} when the browser can't decode the format at all (e.g. HEIC on
 * desktop Chrome) or the photo is still too big at the lowest quality step.
 */
export async function compressImage(
  file: File,
  {
    maxEdge = MAX_IMAGE_EDGE,
    targetBytes = TARGET_IMAGE_BYTES,
    bestEffort = false,
  }: CompressImageOptions = {},
): Promise<File> {
  let image: ImageBitmap | HTMLImageElement;
  try {
    image = await decode(file);
  } catch {
    throw new CompressImageError(
      `"${file.name}" couldn't be opened. Try a JPEG or PNG photo, or a screenshot of the receipt.`,
    );
  }

  try {
    const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      throw new CompressImageError(`"${file.name}" couldn't be prepared for upload. Please try again.`);
    }
    // A transparent PNG would otherwise turn black once flattened to JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await canvasToJpeg(canvas, targetBytes);
    if (blob && (bestEffort || blob.size < targetBytes)) {
      return new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: Date.now() });
    }
    throw new CompressImageError(`"${file.name}" is too large even after compressing. Try a smaller photo.`);
  } finally {
    if ("close" in image) image.close();
  }
}
