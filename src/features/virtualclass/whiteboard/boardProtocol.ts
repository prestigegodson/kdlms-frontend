import {
  type Board,
  type BoardItem,
  type BoardPage,
  deletePage,
  dropItems,
  goToPage,
  insertItems,
  insertPage,
  MAX_PAGES,
  type PlacedItem,
  type Point,
  type StrokeItem,
} from "./boardModel";

/**
 * What the tutor's and a student's boards say to each other. On the wire a message is the length
 * of its JSON (4 bytes), the JSON, and for `page-image` the JPEG.
 */

export type PageInfo = Omit<BoardPage, "items">;

/** What the tutor sends. */
export type TutorMessage =
  /** Replaces the student's board. The items follow in `item-add` messages. */
  | { type: "open"; pages: PageInfo[]; currentPageId: string }
  | { type: "close" }
  | { type: "page-add"; page: PageInfo; index: number }
  | { type: "page-delete"; pageId: string }
  | { type: "page-goto"; pageId: string }
  /** `entries` are in ascending order of index. */
  | { type: "item-add"; pageId: string; entries: PlacedItem[] }
  | { type: "item-remove"; pageId: string; itemIds: string[] }
  /** `stroke` holds only the points drawn since the last message about it. */
  | { type: "stroke-points"; pageId: string; stroke: StrokeItem }
  /** `at` is null when the laser goes off. */
  | { type: "laser"; pageId: string; at: Point | null }
  | { type: "page-image"; pageId: string; jpeg: Uint8Array }
  /** Sent only to the student it is about. */
  | { type: "allow-draw"; allowed: boolean };

/** What a student who may draw sends, to the tutor only. */
export type StudentMessage = Extract<
  TutorMessage,
  { type: "item-add" | "item-remove" | "stroke-points" }
>;

const ITEMS_PER_MESSAGE = 100;
/** Points travel as whole numbers; the board rounds to four decimals anyway. */
const POINT_SCALE = 10_000;
const LENGTH_BYTES = 4;

// ---- sending -------------------------------------------------------------------------------------

export function encodeMessage(message: TutorMessage): Uint8Array {
  const { jpeg, ...rest } =
    message.type === "page-image" ? message : { ...message, jpeg: new Uint8Array(0) };
  const json = new TextEncoder().encode(JSON.stringify(toWire(rest as TutorMessage)));
  const bytes = new Uint8Array(LENGTH_BYTES + json.length + jpeg.length);
  new DataView(bytes.buffer).setUint32(0, json.length);
  bytes.set(json, LENGTH_BYTES);
  bytes.set(jpeg, LENGTH_BYTES + json.length);
  return bytes;
}

function toWire(message: TutorMessage): unknown {
  if (message.type === "stroke-points") {
    return { ...message, stroke: itemToWire(message.stroke) };
  }
  if (message.type === "item-add") {
    const entries = message.entries.map(({ index, item }) => ({ index, item: itemToWire(item) }));
    return { ...message, entries };
  }
  return message;
}

function itemToWire(item: BoardItem): unknown {
  if (item.type !== "stroke") return item;
  const points: number[] = [];
  for (const { x, y } of item.points) {
    points.push(Math.round(x * POINT_SCALE), Math.round(y * POINT_SCALE));
  }
  return { ...item, points };
}

// ---- receiving -----------------------------------------------------------------------------------

type Fields = Record<string, unknown>;

/** The message, or `null` for anything malformed. Unknown fields are dropped. */
export function decodeMessage(bytes: Uint8Array): TutorMessage | null {
  if (bytes.length < LENGTH_BYTES) return null;
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  const end = LENGTH_BYTES + length;
  if (end > bytes.length) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes.subarray(LENGTH_BYTES, end)));
  } catch {
    return null;
  }
  return isFields(raw) ? parseMessage(raw, bytes.subarray(end)) : null;
}

function parseMessage(raw: Fields, rest: Uint8Array): TutorMessage | null {
  const { type, pageId } = raw;
  switch (type) {
    case "close":
      return { type };
    case "allow-draw":
      return typeof raw.allowed === "boolean" ? { type, allowed: raw.allowed } : null;
    case "open": {
      const pages = parseList(raw.pages, parsePage);
      if (!pages || pages.length === 0 || pages.length > MAX_PAGES) return null;
      const ids = new Set(pages.map((page) => page.id));
      if (ids.size !== pages.length) return null;
      const { currentPageId } = raw;
      return isId(currentPageId) && ids.has(currentPageId) ? { type, pages, currentPageId } : null;
    }
    case "page-add": {
      const page = parsePage(raw.page);
      return page && isIndex(raw.index) ? { type, page, index: raw.index } : null;
    }
  }
  // Everything else is about one page.
  if (!isId(pageId)) return null;
  switch (type) {
    case "page-delete":
    case "page-goto":
      return { type, pageId };
    case "item-add": {
      const entries = parseList(raw.entries, parseEntry);
      return entries && { type, pageId, entries };
    }
    case "item-remove": {
      const itemIds = parseList(raw.itemIds, (id) => (isId(id) ? id : null));
      return itemIds && { type, pageId, itemIds };
    }
    case "stroke-points": {
      const stroke = parseItem(raw.stroke);
      return stroke?.type === "stroke" ? { type, pageId, stroke } : null;
    }
    case "laser": {
      if (raw.at === null) return { type, pageId, at: null };
      const at = parsePoint(raw.at);
      return at && { type, pageId, at };
    }
    case "page-image":
      return isJpeg(rest) ? { type, pageId, jpeg: rest } : null;
    default:
      return null;
  }
}

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 64;
const isIndex = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;
const isBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && value >= min && value <= max;
/** Thickness, text size and text width: a fraction of the page's width. */
const isLength = (value: unknown): value is number => isBetween(value, 0, 2);
const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** `null` unless every entry is valid. */
function parseList<T>(value: unknown, parse: (entry: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: T[] = [];
  for (const entry of value) {
    const result = parse(entry);
    if (result === null) return null;
    parsed.push(result);
  }
  return parsed;
}

function parsePage(value: unknown): PageInfo | null {
  if (!isFields(value)) return null;
  const { id, background, aspect } = value;
  if (!isId(id) || !isBetween(aspect, 0.001, 1000)) return null;
  switch (background) {
    case "blank":
    case "lined":
    case "squared":
    case "image":
      return { id, background, aspect };
    default:
      return null;
  }
}

function parseEntry(value: unknown): PlacedItem | null {
  if (!isFields(value) || !isIndex(value.index)) return null;
  const item = parseItem(value.item);
  return item && { index: value.index, item };
}

function parsePoint(value: unknown): Point | null {
  if (!isFields(value)) return null;
  const { x, y } = value;
  return isBetween(x, -1, 1000) && isBetween(y, -1, 1000) ? { x, y } : null;
}

function parsePoints(value: unknown): Point[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length % 2 !== 0) return null;
  const points: Point[] = [];
  for (let index = 0; index < value.length; index += 2) {
    const [x, y]: unknown[] = [value[index], value[index + 1]];
    if (typeof x !== "number" || typeof y !== "number") return null;
    const point = parsePoint({ x: x / POINT_SCALE, y: y / POINT_SCALE });
    if (!point) return null;
    points.push(point);
  }
  return points;
}

function parseItem(value: unknown): BoardItem | null {
  if (!isFields(value)) return null;
  const { id, type, color, width } = value;
  if (!isId(id) || !isColor(color) || !isLength(width)) return null;
  switch (type) {
    case "stroke": {
      const points = parsePoints(value.points);
      const { highlighter } = value;
      if (!points || typeof highlighter !== "boolean") return null;
      return { id, type, highlighter, color, width, points };
    }
    case "text": {
      const at = parsePoint(value.at);
      const lines = parseList(value.lines, (line) => (typeof line === "string" ? line : null));
      const { size } = value;
      return at && lines && isLength(size) ? { id, type, color, size, at, lines, width } : null;
    }
    case "shape": {
      const from = parsePoint(value.from);
      const to = parsePoint(value.to);
      const { shape } = value;
      if (!from || !to) return null;
      switch (shape) {
        case "line":
        case "arrow":
        case "rectangle":
        case "ellipse":
          return { id, type, shape, color, width, from, to };
        default:
          return null;
      }
    }
    default:
      return null;
  }
}

// ---- keeping two boards in step ------------------------------------------------------------------

/** Everything a student without a board needs, except images. The current page comes first. */
export function wholeBoard(board: Board): TutorMessage[] {
  const pages = board.pages.map(pageInfo);
  const current = board.pages.filter((page) => page.id === board.currentPageId);
  const others = board.pages.filter((page) => page.id !== board.currentPageId);
  return [
    { type: "open", pages, currentPageId: board.currentPageId },
    ...[...current, ...others].flatMap((page) => itemAdds(page.id, placed(page.items))),
  ];
}

/** The messages that turn a copy of `before` into `after`. */
export function boardChanges(before: Board, after: Board): TutorMessage[] {
  const messages: TutorMessage[] = [];
  const previous = new Map(before.pages.map((page) => [page.id, page]));
  const remaining = new Set(after.pages.map((page) => page.id));
  for (const { id } of before.pages) {
    if (!remaining.has(id)) messages.push({ type: "page-delete", pageId: id });
  }
  after.pages.forEach((page, index) => {
    const old = previous.get(page.id);
    if (old === page) return;
    if (!old) messages.push({ type: "page-add", page: pageInfo(page), index });
    const oldItems = old?.items ?? [];
    const oldIds = new Set(oldItems.map((item) => item.id));
    const newIds = new Set(page.items.map((item) => item.id));
    const itemIds = oldItems.map((item) => item.id).filter((id) => !newIds.has(id));
    if (itemIds.length > 0) messages.push({ type: "item-remove", pageId: page.id, itemIds });
    const added = placed(page.items).filter(({ item }) => !oldIds.has(item.id));
    messages.push(...itemAdds(page.id, added));
  });
  if (before.currentPageId !== after.currentPageId) {
    messages.push({ type: "page-goto", pageId: after.currentPageId });
  }
  return messages;
}

/** Makes the change on a student's copy. Messages that don't change the board leave it as it is. */
export function applyBoardMessage(board: Board, message: TutorMessage): Board {
  switch (message.type) {
    case "open":
      return {
        pages: message.pages.map((page) => ({ ...page, items: [] })),
        currentPageId: message.currentPageId,
        undo: [],
        redo: [],
      };
    case "page-add":
      return insertPage(board, { ...message.page, items: [] }, message.index);
    case "page-delete":
      return deletePage(board, message.pageId);
    case "page-goto":
      return goToPage(board, message.pageId);
    case "item-add":
      return insertItems(board, message.pageId, message.entries);
    case "item-remove":
      return dropItems(board, message.pageId, message.itemIds);
    default:
      return board;
  }
}

function pageInfo({ id, background, aspect }: BoardPage): PageInfo {
  return { id, background, aspect };
}

function placed(items: BoardItem[]): PlacedItem[] {
  return items.map((item, index) => ({ index, item }));
}

function itemAdds(pageId: string, entries: PlacedItem[]): TutorMessage[] {
  const messages: TutorMessage[] = [];
  for (let start = 0; start < entries.length; start += ITEMS_PER_MESSAGE) {
    const some = entries.slice(start, start + ITEMS_PER_MESSAGE);
    messages.push({ type: "item-add", pageId, entries: some });
  }
  return messages;
}
