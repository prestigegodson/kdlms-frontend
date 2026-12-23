import { canvasToJpeg } from "@/utils/compressImage";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const MAX_EDGE = 1600;
const MIN_EDGE = 200;
const TARGET_BYTES = 400 * 1024;

/** `message` is safe to show the user. */
export class BoardFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BoardFileError";
  }
}

/**
 * What `draw` draws, as a JPEG of at most `maxBytes`: at a lower quality if need be, then smaller.
 * `draw` works in page units, as in `drawBoard.ts`.
 */
export async function drawJpeg(
  aspect: number,
  maxBytes: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): Promise<Blob> {
  for (let edge = MAX_EDGE; edge >= MIN_EDGE; edge *= 0.7) {
    const canvas = document.createElement("canvas");
    try {
      canvas.width = Math.max(1, Math.round(edge / Math.max(1, aspect)));
      canvas.height = Math.max(1, Math.round(canvas.width * aspect));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.scale(canvas.width, canvas.width);
      draw(ctx);
      const jpeg = await canvasToJpeg(canvas, Math.min(TARGET_BYTES, maxBytes));
      if (!jpeg) break;
      if (jpeg.size <= maxBytes) return jpeg;
    } finally {
      // iOS keeps a canvas's memory long after it is dropped, unless it is emptied.
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  throw new BoardFileError("This device couldn't prepare the whiteboard. Try again.");
}
