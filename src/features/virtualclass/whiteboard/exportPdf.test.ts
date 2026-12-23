import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_FILE_BYTES } from "./boardJpeg";
import { addImagePages, addItem, addPage, createBoard } from "./boardModel";
import { exportPdf } from "./exportPdf";
import { readBytes } from "./readBytes";

vi.mock("@/utils/compressImage", async () => ({
  ...(await vi.importActual<typeof import("@/utils/compressImage")>("@/utils/compressImage")),
  loadImage: vi.fn(async () => ({})),
}));

/** The start of a real JPEG, 16 x 12, which is all jsPDF reads. */
const HEADER = [
  0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xc0,
  0, 17, 8, 0, 12, 0, 16, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
];
const jpeg = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(HEADER);
  return new Blob([bytes], { type: "image/jpeg" });
};
const ctx = new Proxy({} as Record<string, unknown>, {
  get: (target, key: string) => (target[key] ??= vi.fn()),
});
let widths: number[];

/** `size` is given the canvas's width. */
function stubCanvas(size: (width: number) => number) {
  widths = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done,
  ) {
    widths.push(this.width);
    done(jpeg(size(this.width)));
  });
}

const text = async (blob: Blob) => new TextDecoder("latin1").decode(await readBytes(blob));

describe("exportPdf", () => {
  beforeEach(() => stubCanvas(() => 1000));
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, "fonts");
  });

  it("makes one page per board page, in its shape", async () => {
    let board = addPage(createBoard(), "lined");
    board = addImagePages(board, [{ id: "tall", aspect: 2 }]);
    const progress = vi.fn();
    const pdf = await text(await exportPdf(board.pages, new Map([["tall", jpeg(50)]]), progress));
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(3);
    expect(pdf).toMatch(/\/MediaBox \[0 0 842\.? 631\.5/);
    expect(pdf).toMatch(/\/MediaBox \[0 0 421\.? 842/);
    expect(progress).toHaveBeenLastCalledWith(1);
  });

  it("shrinks pages until the file fits", async () => {
    let board = createBoard();
    while (board.pages.length < 50) board = addPage(board, "blank");
    // Far over the limit at full size.
    stubCanvas((width) => width * 1000);
    const pdf = await exportPdf(board.pages, new Map(), vi.fn());
    expect(pdf.size).toBeLessThanOrEqual(MAX_FILE_BYTES);
    expect(Math.min(...widths)).toBeLessThan(1600);
  });

  it("loads the font for the letters on the board first", async () => {
    const load = vi.fn(async () => []);
    Object.defineProperty(document, "fonts", { value: { load }, configurable: true });
    const board = createBoard();
    const pages = addItem(board, board.currentPageId, {
      id: "t",
      type: "text",
      color: "#0f172a",
      size: 0.04,
      at: { x: 0, y: 0 },
      lines: ["₦5,000"],
      width: 0.2,
    }).pages;
    await exportPdf(pages, new Map(), vi.fn());
    expect(load).toHaveBeenCalledWith(expect.stringContaining("Inter Variable"), "₦5,000");
  });
});
