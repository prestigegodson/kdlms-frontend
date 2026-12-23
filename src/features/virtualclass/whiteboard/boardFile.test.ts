import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_FILE_BYTES } from "./boardJpeg";
import { readBoardFile, writeBoardFile } from "./boardFile";
import { addImagePages, addItem, addPage, createBoard, type StrokeItem } from "./boardModel";
import { readBytes } from "./readBytes";

vi.mock("@/utils/compressImage", async () => ({
  ...(await vi.importActual<typeof import("@/utils/compressImage")>("@/utils/compressImage")),
  loadImage: vi.fn(async () => ({})),
}));

const stroke = (id: string): StrokeItem => ({
  id,
  type: "stroke",
  highlighter: true,
  color: "#facc15",
  width: 0.02,
  points: [
    { x: 0.1, y: 0.2 },
    { x: 0.3, y: 0.4 },
  ],
});
const jpeg = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff]);
  return new Blob([bytes], { type: "image/jpeg" });
};

function sample() {
  let board = createBoard();
  for (let index = 0; index < 150; index++) {
    board = addItem(board, board.currentPageId, stroke(`s${index}`));
  }
  board = addItem(board, board.currentPageId, {
    id: "text",
    type: "text",
    color: "#0f172a",
    size: 0.04,
    at: { x: 0.1, y: 0.1 },
    lines: ["₦5,000", "Ọjọ́"],
    width: 0.2,
  });
  board = addPage(board, "squared");
  board = addImagePages(board, [{ id: "worksheet", aspect: 1.4 }]);
  return { board, images: new Map([["worksheet", jpeg(500)]]) };
}

describe("board file", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("brings back every page, item and image, without the undo history", async () => {
    const saved = sample();
    const file = await writeBoardFile(saved);
    const opened = await readBoardFile(file);
    expect(opened.board).toEqual({ ...saved.board, undo: [], redo: [] });
    expect(Array.from(opened.images.keys())).toEqual(["worksheet"]);
    expect(await readBytes(opened.images.get("worksheet")!)).toEqual(await readBytes(jpeg(500)));
  });

  it("refuses a file that is damaged or isn't a board", async () => {
    const bytes = await readBytes(await writeBoardFile(sample()));
    const wrong = [
      new Blob([]),
      new Blob(["KDWB1"]),
      new Blob(["%PDF-1.4 something else"]),
      new Blob([bytes.slice(0, bytes.length - 10)]),
      new Blob([bytes, "extra"]),
    ];
    for (const file of wrong) await expect(readBoardFile(file)).rejects.toThrow("damaged");
  });

  it("makes the largest images smaller when the file would pass the limit", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      scale: vi.fn(),
      drawImage: vi.fn(),
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(jpeg(1000)));
    const board = addImagePages(createBoard(), [
      { id: "small", aspect: 1 },
      { id: "large", aspect: 1 },
    ]);
    const images = new Map([
      ["small", jpeg(2000)],
      ["large", jpeg(MAX_FILE_BYTES)],
    ]);
    const file = await writeBoardFile({ board, images });
    expect(file.size).toBeLessThanOrEqual(MAX_FILE_BYTES);
    const opened = await readBoardFile(file);
    expect(opened.images.get("small")!.size).toBe(2000);
    expect(opened.images.get("large")!.size).toBe(1000);
  });
});
