/**
 * The whiteboard's data and every change that can be made to it, as plain functions over plain
 * JSON. A change returns a new board, or the same one when there was nothing to do.
 *
 * All lengths (positions, thickness, text size) are fractions of the page's width, on both axes:
 * x runs 0..1 and y runs 0..`aspect`. The board therefore looks the same at any screen size.
 */

export const MAX_PAGES = 50;
export const DEFAULT_ASPECT = 3 / 4;

/** An "image" page's JPEG is kept outside the board, under the page's id. */
export type PageBackground = "blank" | "lined" | "squared" | "image";
export type ShapeKind = "line" | "arrow" | "rectangle" | "ellipse";

export interface Point {
  x: number;
  y: number;
}

export interface StrokeItem {
  id: string;
  type: "stroke";
  highlighter: boolean;
  color: string;
  width: number;
  points: Point[];
}

export interface TextItem {
  id: string;
  type: "text";
  color: string;
  /** Font size. */
  size: number;
  /** Top-left corner of the first line. */
  at: Point;
  /** Already wrapped, so every device breaks the lines in the same places. */
  lines: string[];
  /** Width of the longest line when it was typed. */
  width: number;
}

export interface ShapeItem {
  id: string;
  type: "shape";
  shape: ShapeKind;
  color: string;
  width: number;
  from: Point;
  to: Point;
}

export type BoardItem = StrokeItem | TextItem | ShapeItem;

export interface BoardPage {
  id: string;
  background: PageBackground;
  /** Height divided by width. */
  aspect: number;
  /** Bottom to top. */
  items: BoardItem[];
}

/** An item with its place in the page's stack. */
export interface PlacedItem {
  index: number;
  item: BoardItem;
}

/** One undoable step: items added to or removed from a page. */
interface BoardStep {
  type: "add" | "remove";
  pageId: string;
  /** In ascending order of index. */
  entries: PlacedItem[];
}

export interface Board {
  /** Never empty. */
  pages: BoardPage[];
  currentPageId: string;
  undo: BoardStep[];
  redo: BoardStep[];
}

function createPage(background: PageBackground): BoardPage {
  return { id: crypto.randomUUID(), background, aspect: DEFAULT_ASPECT, items: [] };
}

export function createBoard(): Board {
  const page = createPage("blank");
  return { pages: [page], currentPageId: page.id, undo: [], redo: [] };
}

export function currentPage(board: Board): BoardPage {
  return board.pages.find((page) => page.id === board.currentPageId) ?? board.pages[0];
}

/** Adds a page after the current one and goes to it. */
export function addPage(board: Board, background: PageBackground): Board {
  if (board.pages.length >= MAX_PAGES) return board;
  const page = createPage(background);
  const index = board.pages.findIndex((candidate) => candidate.id === board.currentPageId) + 1;
  return {
    ...board,
    pages: [...board.pages.slice(0, index), page, ...board.pages.slice(index)],
    currentPageId: page.id,
  };
}

/** Adds pages for imported images after the current one, as many as fit, and goes to the first. */
export function addImagePages(board: Board, images: { id: string; aspect: number }[]): Board {
  const pages = images
    .slice(0, MAX_PAGES - board.pages.length)
    .map(({ id, aspect }): BoardPage => ({ id, background: "image", aspect, items: [] }));
  if (pages.length === 0) return board;
  const index = board.pages.findIndex((page) => page.id === board.currentPageId) + 1;
  return {
    ...board,
    pages: [...board.pages.slice(0, index), ...pages, ...board.pages.slice(index)],
    currentPageId: pages[0].id,
  };
}

/** Deletes a page and its undo history. The last page stays. */
export function deletePage(board: Board, pageId: string): Board {
  const index = board.pages.findIndex((page) => page.id === pageId);
  if (index < 0 || board.pages.length === 1) return board;
  const pages = board.pages.filter((page) => page.id !== pageId);
  return {
    pages,
    currentPageId:
      board.currentPageId === pageId
        ? pages[Math.min(index, pages.length - 1)].id
        : board.currentPageId,
    undo: board.undo.filter((step) => step.pageId !== pageId),
    redo: board.redo.filter((step) => step.pageId !== pageId),
  };
}

export function goToPage(board: Board, pageId: string): Board {
  if (board.currentPageId === pageId || !board.pages.some((page) => page.id === pageId)) {
    return board;
  }
  return { ...board, currentPageId: pageId };
}

export function addItem(board: Board, pageId: string, item: BoardItem): Board {
  const page = board.pages.find((candidate) => candidate.id === pageId);
  if (!page) return board;
  return commit(board, { type: "add", pageId, entries: [{ index: page.items.length, item }] });
}

export function removeItems(board: Board, pageId: string, itemIds: string[]): Board {
  const page = board.pages.find((candidate) => candidate.id === pageId);
  if (!page) return board;
  const entries = page.items
    .map((item, index) => ({ index, item }))
    .filter(({ item }) => itemIds.includes(item.id));
  return entries.length === 0 ? board : commit(board, { type: "remove", pageId, entries });
}

export function clearPage(board: Board, pageId: string): Board {
  const page = board.pages.find((candidate) => candidate.id === pageId);
  return page
    ? removeItems(
        board,
        pageId,
        page.items.map((item) => item.id),
      )
    : board;
}

/** Undoes the last change on any page, and goes to that page. */
export function undo(board: Board): Board {
  const step = board.undo[board.undo.length - 1];
  if (!step) return board;
  const opposite: BoardStep = { ...step, type: step.type === "add" ? "remove" : "add" };
  return {
    pages: applyStep(board.pages, opposite),
    currentPageId: step.pageId,
    undo: board.undo.slice(0, -1),
    redo: [...board.redo, step],
  };
}

/** Repeats the last undone change, and goes to its page. */
export function redo(board: Board): Board {
  const step = board.redo[board.redo.length - 1];
  if (!step) return board;
  return {
    pages: applyStep(board.pages, step),
    currentPageId: step.pageId,
    undo: [...board.undo, step],
    redo: board.redo.slice(0, -1),
  };
}

// The next three are for changes made on someone else's board: they leave no undo history.

export function insertPage(board: Board, page: BoardPage, index: number): Board {
  if (board.pages.length >= MAX_PAGES || board.pages.some(({ id }) => id === page.id)) return board;
  return { ...board, pages: [...board.pages.slice(0, index), page, ...board.pages.slice(index)] };
}

export function insertItems(board: Board, pageId: string, entries: PlacedItem[]): Board {
  return { ...board, pages: applyStep(board.pages, { type: "add", pageId, entries }) };
}

export function dropItems(board: Board, pageId: string, itemIds: string[]): Board {
  const dropped = new Set(itemIds);
  return {
    ...board,
    pages: board.pages.map((page) =>
      page.id === pageId
        ? { ...page, items: page.items.filter((item) => !dropped.has(item.id)) }
        : page,
    ),
  };
}

function commit(board: Board, step: BoardStep): Board {
  return {
    ...board,
    pages: applyStep(board.pages, step),
    undo: [...board.undo, step],
    redo: [],
  };
}

function applyStep(pages: BoardPage[], step: BoardStep): BoardPage[] {
  return pages.map((page) => {
    if (page.id !== step.pageId) return page;
    if (step.type === "remove") {
      const removed = new Set(step.entries.map(({ item }) => item.id));
      return { ...page, items: page.items.filter((item) => !removed.has(item.id)) };
    }
    const items = [...page.items];
    // Entries are in ascending order, so each index is right by the time it is reached.
    for (const { index, item } of step.entries) items.splice(index, 0, item);
    return { ...page, items };
  });
}
