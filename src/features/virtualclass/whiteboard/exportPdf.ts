import { loadImage } from "@/utils/compressImage";
import { BoardFileError, drawJpeg, MAX_FILE_BYTES } from "./boardJpeg";
import type { BoardPage } from "./boardModel";
import { BOARD_FONT, drawBackground, drawItem } from "./drawBoard";
import { importInCall } from "./importInCall";
import { readBytes } from "./readBytes";

/** A4's long side, in points. */
const PAGE_EDGE = 842;
/** For everything in the PDF that isn't a page's picture. */
const OVERHEAD_BYTES = 1024 * 1024;

/**
 * The pages as a PDF of pictures: ₦, accented letters and highlighter look exactly as they do on
 * the board, which a PDF's own text and drawing can't promise.
 */
export async function exportPdf(
  pages: BoardPage[],
  images: ReadonlyMap<string, Blob>,
  onProgress: (fraction: number) => void,
): Promise<Blob> {
  const { jsPDF } = await importInCall(() => import("jspdf")).catch(() => {
    throw new BoardFileError(
      "The PDF maker couldn't be loaded. Check your connection and try again.",
    );
  });
  await loadBoardFont(pages);
  const maxBytes = (MAX_FILE_BYTES - OVERHEAD_BYTES) / pages.length;
  const pdf = new jsPDF({ unit: "pt", format: [PAGE_EDGE, PAGE_EDGE] });
  pdf.deletePage(1);
  // One at a time, so that only one page is ever in memory as a canvas.
  for (let index = 0; index < pages.length; index++) {
    const page = pages[index];
    const blob = images.get(page.id);
    const image = blob ? await loadImage(blob) : null;
    const jpeg = await drawJpeg(page.aspect, maxBytes, (ctx) => {
      drawBackground(ctx, page, image);
      page.items.forEach((item) => drawItem(ctx, item));
    });
    const width = PAGE_EDGE / Math.max(1, page.aspect);
    const height = width * page.aspect;
    pdf.addPage([width, height], width > height ? "landscape" : "portrait");
    pdf.addImage(await readBytes(jpeg), "JPEG", 0, 0, width, height);
    onProgress((index + 1) / pages.length);
  }
  return pdf.output("blob");
}

/**
 * Inter comes in a file per alphabet, each fetched when first needed, so a canvas draws ₦ in
 * another font unless its file is asked for. Old browsers can't ask, and keep the other font.
 */
async function loadBoardFont(pages: BoardPage[]) {
  const text = pages
    .flatMap((page) => page.items)
    .map((item) => (item.type === "text" ? item.lines.join("") : ""))
    .join("");
  if (text === "" || !document.fonts?.load) return;
  await document.fonts.load(`16px ${BOARD_FONT}`, text).catch(() => undefined);
}
