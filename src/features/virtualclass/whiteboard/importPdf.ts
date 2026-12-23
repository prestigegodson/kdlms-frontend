import PdfWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs?worker";
import { canvasToJpeg } from "@/utils/compressImage";
import { importInCall } from "./importInCall";

/** A PDF page or picture, ready to become a page of the board. */
export interface ImportedPage {
  image: Blob;
  /** Height divided by width. */
  aspect: number;
}

export const IMAGE_MAX_EDGE = 1600;
export const IMAGE_TARGET_BYTES = 300 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const THUMBNAIL_MAX_EDGE = 300;

/** `message` is safe to show the user. */
export class ImportPdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportPdfError";
  }
}

export interface OpenedPdf {
  pageCount: number;
  renderThumbnail: (pageNumber: number) => Promise<ImportedPage>;
  renderPage: (pageNumber: number) => Promise<ImportedPage>;
  close: () => void;
}

/** Opens a PDF on this device; nothing is uploaded. Call `close` when done, to free its memory. */
export async function openPdf(file: File): Promise<OpenedPdf> {
  if (file.size > MAX_PDF_BYTES) {
    throw new ImportPdfError(`"${file.name}" is larger than 10 MB. Try a smaller file.`);
  }
  if (!canRunPdfJs()) {
    throw new ImportPdfError(
      "This browser is too old to open PDFs. Update it, or add the pages as images instead.",
    );
  }

  const { getDocument, PDFWorker } = await loadPdfJs();
  const data = await file.arrayBuffer().catch(() => {
    throw new ImportPdfError(`"${file.name}" couldn't be read. Choose it again.`);
  });
  const port = new PdfWorker();
  // pdf.js waits forever for a worker that failed to load or crashed.
  const crashed = new Promise<never>((_, reject) => {
    port.onerror = () => reject(loadError());
  });
  crashed.catch(() => undefined);
  const task = getDocument({
    data,
    // Its types say `null`, but any worker is accepted.
    worker: new PDFWorker({ port: port as unknown as null }),
    isEvalSupported: false,
  });
  const close = () => {
    void task.destroy().catch(() => undefined);
    port.terminate();
  };

  try {
    const pdf = await Promise.race([task.promise, crashed]);

    async function render(pageNumber: number, maxEdge: number): Promise<ImportedPage> {
      const page = await pdf.getPage(pageNumber);
      const canvas = document.createElement("canvas");
      try {
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: maxEdge / Math.max(natural.width, natural.height),
        });
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const canvasContext = canvas.getContext("2d");
        if (!canvasContext) throw new Error("No canvas");
        await page.render({ canvasContext, viewport }).promise;
        const image = await canvasToJpeg(canvas, IMAGE_TARGET_BYTES);
        if (!image) throw new Error("No JPEG");
        return { image, aspect: canvas.height / canvas.width };
      } finally {
        page.cleanup();
        // iOS keeps a canvas's memory long after it is dropped, unless it is emptied.
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    // One page at a time: a scanned page can take 100 MB while it is drawn.
    let last: Promise<unknown> = Promise.resolve();
    const enqueue = (pageNumber: number, maxEdge: number) => {
      const next = last.then(() => Promise.race([render(pageNumber, maxEdge), crashed]));
      last = next.catch(() => undefined);
      return next;
    };

    return {
      pageCount: pdf.numPages,
      renderThumbnail: (pageNumber) => enqueue(pageNumber, THUMBNAIL_MAX_EDGE),
      renderPage: (pageNumber) => enqueue(pageNumber, IMAGE_MAX_EDGE),
      close,
    };
  } catch (error) {
    close();
    if (error instanceof ImportPdfError) throw error;
    if (error instanceof Error && error.name === "PasswordException") {
      throw new ImportPdfError(
        `"${file.name}" is password-protected. Remove the password and try again.`,
      );
    }
    throw new ImportPdfError(`"${file.name}" is damaged or isn't a PDF.`);
  }
}

/**
 * True from about Chrome 99 and Safari 16.4, close to what our pdf.js version needs. These two are
 * checked because our polyfills don't add them to older browsers.
 */
function canRunPdfJs(): boolean {
  return (
    typeof OffscreenCanvas !== "undefined" &&
    typeof CanvasRenderingContext2D !== "undefined" &&
    "roundRect" in CanvasRenderingContext2D.prototype
  );
}

async function loadPdfJs() {
  try {
    return await importInCall(() => import("pdfjs-dist/legacy/build/pdf.mjs"));
  } catch {
    throw loadError();
  }
}

function loadError() {
  return new ImportPdfError(
    "The PDF reader couldn't be loaded. Check your connection and try again.",
  );
}
