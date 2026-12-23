import { describe, expect, it } from "vitest";
import {
  addImagePages,
  addItem,
  addPage,
  type Board,
  type BoardItem,
  clearPage,
  createBoard,
  deletePage,
  goToPage,
  redo,
  removeItems,
  undo,
} from "./boardModel";
import {
  applyBoardMessage,
  boardChanges,
  type TutorMessage,
  decodeMessage,
  encodeMessage,
  wholeBoard,
} from "./boardProtocol";

const stroke = (id: string): BoardItem => ({
  id,
  type: "stroke",
  highlighter: false,
  color: "#0f172a",
  width: 0.004,
  points: [
    { x: 0.1234, y: 0.5678 },
    { x: 1, y: 0 },
  ],
});
const text: BoardItem = {
  id: "t",
  type: "text",
  color: "#dc2626",
  size: 0.04,
  at: { x: 0.1, y: 0.2 },
  lines: ["₦500 é", ""],
  width: 0.3,
};
const shape: BoardItem = {
  id: "s",
  type: "shape",
  shape: "arrow",
  color: "#2563eb",
  width: 0.004,
  from: { x: 0, y: 0 },
  to: { x: 0.5, y: 0.5 },
};
const page = { id: "p", background: "image", aspect: 1.4142 } as const;

const encodeRaw = (value: unknown) => encodeMessage(value as TutorMessage);

describe("messages", () => {
  it.each<TutorMessage>([
    { type: "open", pages: [page], currentPageId: "p" },
    { type: "close" },
    { type: "page-add", page, index: 3 },
    { type: "page-delete", pageId: "p" },
    { type: "page-goto", pageId: "p" },
    {
      type: "item-add",
      pageId: "p",
      entries: [stroke("a"), text, shape].map((item, index) => ({ index, item })),
    },
    { type: "item-remove", pageId: "p", itemIds: ["a", "b"] },
    { type: "stroke-points", pageId: "p", stroke: stroke("a") as never },
    { type: "laser", pageId: "p", at: { x: 0.5, y: 0.5 } },
    { type: "laser", pageId: "p", at: null },
    { type: "page-image", pageId: "p", jpeg: new Uint8Array([0xff, 0xd8, 0xff, 1, 2]) },
    { type: "allow-draw", allowed: true },
  ])("carries $type", (message) => {
    const decoded = decodeMessage(encodeMessage(message));
    if (message.type === "page-image" && decoded?.type === "page-image") {
      expect(Array.from(decoded.jpeg)).toEqual(Array.from(message.jpeg));
    } else {
      expect(decoded).toEqual(message);
    }
  });

  const manyPages = Array.from({ length: 51 }, (_, index) => ({ ...page, id: `p${index}` }));
  const entry = (item: unknown) => ({
    type: "item-add",
    pageId: "p",
    entries: [{ index: 0, item }],
  });
  it.each<[string, unknown]>([
    ["an unknown type", { type: "allow-everything", pageId: "p" }],
    ["no page id", { type: "page-goto" }],
    ["a long id", { type: "page-goto", pageId: "p".repeat(65) }],
    ["no pages", { type: "open", pages: [], currentPageId: "p" }],
    ["too many pages", { type: "open", pages: manyPages, currentPageId: "p1" }],
    ["the same page twice", { type: "open", pages: [page, page], currentPageId: "p" }],
    ["a current page that isn't there", { type: "open", pages: [page], currentPageId: "q" }],
    ["a page with no height", { type: "page-add", page: { ...page, aspect: 0 }, index: 0 }],
    ["a negative index", { type: "page-add", page, index: -1 }],
    ["a colour that isn't one", entry({ ...shape, color: "url(https://example.com)" })],
    ["an unknown shape", entry({ ...shape, shape: "star" })],
    ["a point off the board", entry({ ...shape, to: { x: 1e9, y: 0 } })],
    ["a missing number", entry({ ...shape, to: { x: NaN, y: 0 } })],
    ["text that isn't text", entry({ ...text, lines: [1] })],
    ["a stroke without points", entry({ ...stroke("a"), points: [] })],
    ["a shape sent as a live stroke", { type: "stroke-points", pageId: "p", stroke: shape }],
  ])("drops %s", (_, message) => {
    expect(decodeMessage(encodeRaw(message))).toBeNull();
  });

  it("drops bytes that aren't a message", () => {
    expect(decodeMessage(new Uint8Array(2))).toBeNull();
    expect(decodeMessage(new Uint8Array([0, 0, 0, 200, 1]))).toBeNull();
    expect(decodeMessage(new Uint8Array([0, 0, 0, 2, 1, 1]))).toBeNull();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    expect(decodeMessage(encodeMessage({ type: "page-image", pageId: "p", jpeg: png }))).toBeNull();
  });
});

describe("keeping boards in step", () => {
  const shown = ({ pages, currentPageId }: Board) => ({ pages, currentPageId });
  const follow = (copy: Board, messages: TutorMessage[]) =>
    messages.reduce((board, message) => {
      const decoded = decodeMessage(encodeMessage(message));
      return applyBoardMessage(board, decoded as Parameters<typeof applyBoardMessage>[1]);
    }, copy);

  it("follows every kind of change", () => {
    let tutor = createBoard();
    let student = follow(createBoard(), wholeBoard(tutor));
    const first = tutor.currentPageId;
    const edits: ((board: Board) => Board)[] = [
      (board) => addItem(board, first, stroke("a")),
      (board) => addItem(board, first, stroke("b")),
      (board) => addItem(board, first, text),
      (board) => addItem(board, first, shape),
      (board) => removeItems(board, first, ["b", "s"]),
      // Puts both back in the middle of the stack.
      undo,
      redo,
      undo,
      (board) => addPage(board, "lined"),
      (board) => addItem(board, board.currentPageId, stroke("c")),
      (board) => goToPage(board, first),
      (board) =>
        addImagePages(board, [
          { id: "i1", aspect: 1 },
          { id: "i2", aspect: 2 },
        ]),
      // Goes back to the lined page.
      undo,
      (board) => clearPage(board, first),
      (board) => deletePage(board, "i1"),
      (board) => deletePage(board, board.currentPageId),
    ];
    for (const edit of edits) {
      const after = edit(tutor);
      expect(after).not.toBe(tutor);
      student = follow(student, boardChanges(tutor, after));
      tutor = after;
      expect(shown(student)).toEqual(shown(tutor));
    }
    expect(student.undo).toEqual([]);
  });

  it("sends a busy board in several messages, current page first", () => {
    let board = createBoard();
    const first = board.currentPageId;
    for (let index = 0; index < 250; index++) board = addItem(board, first, stroke(`s${index}`));
    board = addPage(board, "blank");
    board = addItem(board, board.currentPageId, text);
    const messages = wholeBoard(board);
    expect(messages.map(({ type }) => type)).toEqual(["open", ...Array(4).fill("item-add")]);
    expect(messages[1]).toMatchObject({ pageId: board.currentPageId });
    expect(shown(follow(createBoard(), messages))).toEqual(shown(board));
  });
});
