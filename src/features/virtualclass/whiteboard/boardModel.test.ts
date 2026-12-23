import { describe, expect, it } from "vitest";
import {
  addImagePages,
  addItem,
  addPage,
  type Board,
  type BoardItem,
  clearPage,
  createBoard,
  currentPage,
  deletePage,
  goToPage,
  MAX_PAGES,
  redo,
  removeItems,
  undo,
} from "./boardModel";

const item = (id: string): BoardItem => ({
  id,
  type: "stroke",
  highlighter: false,
  color: "#000000",
  width: 0.01,
  points: [{ x: 0, y: 0 }],
});
const draw = (board: Board, ...ids: string[]) =>
  ids.reduce((next, id) => addItem(next, next.currentPageId, item(id)), board);
const ids = (board: Board) => currentPage(board).items.map(({ id }) => id);

describe("boardModel", () => {
  it("undoes and redoes in order", () => {
    let board = draw(createBoard(), "a", "b");
    board = undo(board);
    expect(ids(board)).toEqual(["a"]);
    board = undo(board);
    expect(ids(board)).toEqual([]);
    expect(undo(board)).toBe(board);
    board = redo(redo(board));
    expect(ids(board)).toEqual(["a", "b"]);
    expect(redo(board)).toBe(board);
  });

  it("forgets undone changes once something new is drawn", () => {
    const board = draw(undo(draw(createBoard(), "a")), "b");
    expect(redo(board)).toBe(board);
    expect(ids(board)).toEqual(["b"]);
  });

  it("puts erased items back in their original order", () => {
    const board = draw(createBoard(), "a", "b", "c", "d");
    const erased = removeItems(board, board.currentPageId, ["c", "a"]);
    expect(ids(erased)).toEqual(["b", "d"]);
    expect(ids(undo(erased))).toEqual(["a", "b", "c", "d"]);
    expect(ids(redo(undo(erased)))).toEqual(["b", "d"]);
  });

  it("clears a page in one step", () => {
    const board = draw(createBoard(), "a", "b");
    const cleared = clearPage(board, board.currentPageId);
    expect(ids(cleared)).toEqual([]);
    expect(ids(undo(cleared))).toEqual(["a", "b"]);
  });

  it("returns the same board when nothing changes", () => {
    const board = createBoard();
    expect(clearPage(board, board.currentPageId)).toBe(board);
    expect(removeItems(board, board.currentPageId, ["missing"])).toBe(board);
    expect(goToPage(board, "missing")).toBe(board);
    expect(addItem(board, "missing", item("a"))).toBe(board);
  });

  it("adds a page after the current one, up to the limit", () => {
    const first = createBoard();
    let board = addPage(addPage(first, "lined"), "squared");
    board = addPage(goToPage(board, first.currentPageId), "blank");
    expect(board.pages.map((page) => page.background)).toEqual([
      "blank",
      "blank",
      "lined",
      "squared",
    ]);
    expect(board.currentPageId).toBe(board.pages[1].id);
    while (board.pages.length < MAX_PAGES) board = addPage(board, "blank");
    expect(addPage(board, "blank")).toBe(board);
  });

  it("goes to the page an undone change was on", () => {
    const first = draw(createBoard(), "a");
    const board = undo(addPage(first, "blank"));
    expect(board.currentPageId).toBe(first.currentPageId);
    expect(ids(board)).toEqual([]);
  });

  it("deletes a page with its undo history, but never the last page", () => {
    const first = draw(createBoard(), "a");
    const second = draw(addPage(first, "blank"), "b");
    const board = deletePage(second, second.currentPageId);
    expect(board.currentPageId).toBe(first.currentPageId);
    expect(board.undo).toHaveLength(1);
    expect(ids(undo(board))).toEqual([]);
    expect(deletePage(board, board.currentPageId)).toBe(board);
  });

  it("survives being saved as JSON", () => {
    const board = draw(createBoard(), "a");
    expect(JSON.parse(JSON.stringify(board))).toEqual(board);
  });

  it("adds image pages after the current one, in order, and goes to the first", () => {
    const first = createBoard();
    const board = addImagePages(goToPage(addPage(first, "lined"), first.currentPageId), [
      { id: "a", aspect: 1 },
      { id: "b", aspect: 2 },
    ]);
    expect(board.pages.map(({ background }) => background)).toEqual([
      "blank",
      "image",
      "image",
      "lined",
    ]);
    expect(currentPage(board)).toEqual({ id: "a", background: "image", aspect: 1, items: [] });
    expect(addImagePages(board, [])).toBe(board);
  });

  it("adds only as many image pages as fit", () => {
    const images = Array.from({ length: MAX_PAGES + 5 }, (_, index) => ({
      id: `${index}`,
      aspect: 1,
    }));
    const board = addImagePages(createBoard(), images);
    expect(board.pages).toHaveLength(MAX_PAGES);
    expect(addImagePages(board, [{ id: "more", aspect: 1 }])).toBe(board);
  });
});
