import { loadImage } from "@/utils/compressImage";
import { BoardFileError, drawJpeg, MAX_FILE_BYTES } from "./boardJpeg";
import type { Board } from "./boardModel";
import { applyBoardMessage, decodeMessage, encodeMessage, wholeBoard } from "./boardProtocol";
import { readBytes } from "./readBytes";

/**
 * A board the tutor can reopen and go on drawing. The file is `KDWB1`, then the messages that
 * would send the board to a student (`boardProtocol.ts`), each after its length in 4 bytes.
 */
const MARKER = "KDWB1";
export const BOARD_FILE_TYPE = "application/vnd.kdlms.whiteboard";
const LENGTH_BYTES = 4;
/** For the length and page id that go with an image. */
const IMAGE_OVERHEAD_BYTES = 200;

export interface SavedBoard {
  board: Board;
  images: ReadonlyMap<string, Blob>;
}

export async function writeBoardFile({ board, images }: SavedBoard): Promise<Blob> {
  const drawing = wholeBoard(board).flatMap((message) => framed(encodeMessage(message)));
  const parts: BlobPart[] = [MARKER, ...drawing];
  const pages = board.pages.filter((page) => images.has(page.id));
  let room = MAX_FILE_BYTES - new Blob(parts).size;
  // The smallest first: what they don't use of their share goes to the larger ones.
  pages.sort((a, b) => images.get(a.id)!.size - images.get(b.id)!.size);
  for (let index = 0; index < pages.length; index++) {
    const { id, aspect } = pages[index];
    const share = Math.floor(room / (pages.length - index)) - IMAGE_OVERHEAD_BYTES;
    if (share <= 0) break;
    let image = images.get(id)!;
    if (image.size > share) {
      const original = await loadImage(image);
      image = await drawJpeg(aspect, share, (ctx) => ctx.drawImage(original, 0, 0, 1, aspect));
    }
    // As a Blob, which the browser may keep out of memory.
    const jpeg = await readBytes(image);
    const page = new Blob(framed(encodeMessage({ type: "page-image", pageId: id, jpeg })));
    room -= page.size;
    parts.push(page);
  }
  if (room < 0 || parts.length < 1 + drawing.length + pages.length) {
    throw new BoardFileError("This whiteboard is too large to save. Delete some pages first.");
  }
  return new Blob(parts, { type: BOARD_FILE_TYPE });
}

function framed(message: Uint8Array): Uint8Array<ArrayBuffer>[] {
  const length = new Uint8Array(LENGTH_BYTES);
  new DataView(length.buffer).setUint32(0, message.length);
  return [length, message as Uint8Array<ArrayBuffer>];
}

/** Throws a `BoardFileError` for a file that is damaged or isn't a board. */
export async function readBoardFile(file: Blob): Promise<SavedBoard> {
  const bytes = await readBytes(file);
  const images = new Map<string, Blob>();
  let board: Board | null = null;
  let start = MARKER.length;
  if (new TextDecoder().decode(bytes.subarray(0, start)) !== MARKER) throw damaged();
  while (start < bytes.length) {
    const body = start + LENGTH_BYTES;
    if (body > bytes.length) throw damaged();
    const end = body + new DataView(bytes.buffer).getUint32(start);
    const message = end <= bytes.length ? decodeMessage(bytes.subarray(body, end)) : null;
    if (message?.type === "open" && !board) {
      board = applyBoardMessage({ pages: [], currentPageId: "", undo: [], redo: [] }, message);
    } else if (message?.type === "item-add" && board) {
      board = applyBoardMessage(board, message);
    } else if (message?.type === "page-image" && board) {
      const jpeg = message.jpeg as Uint8Array<ArrayBuffer>;
      images.set(message.pageId, new Blob([jpeg], { type: "image/jpeg" }));
    } else {
      throw damaged();
    }
    start = end;
  }
  if (!board) throw damaged();
  return { board, images };
}

function damaged() {
  return new BoardFileError("This whiteboard's file is damaged and can't be opened.");
}
