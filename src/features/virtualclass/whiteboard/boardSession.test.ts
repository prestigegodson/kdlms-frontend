import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { split } from "./boardChunks";
import {
  addItem,
  addPage,
  clearPage,
  createBoard,
  goToPage,
  type StrokeItem,
  undo,
} from "./boardModel";
import { type TutorMessage, encodeMessage } from "./boardProtocol";
import { BoardSession, LIVE_INTERVAL_MS, withOwnDrawing } from "./boardSession";
import { linkedTransports } from "./linkedTransports";

const stroke = (id: string, length = 1): StrokeItem => ({
  id,
  type: "stroke",
  highlighter: false,
  color: "#0f172a",
  width: 0.004,
  points: Array.from({ length }, (_, index) => ({ x: index / 100, y: 0.5 })),
});
const jpeg = (last: number) => new Blob([new Uint8Array([0xff, 0xd8, 0xff, last])]);

/** Long enough for messages, including images read from a Blob, to go back and forth. */
const settle = async () => {
  for (let count = 0; count < 5; count++) await new Promise((resolve) => setTimeout(resolve, 2));
};
const live = async () => {
  await new Promise((resolve) => setTimeout(resolve, LIVE_INTERVAL_MS + 10));
  await settle();
};

let link: ReturnType<typeof linkedTransports>;
let tutor: BoardSession;
/** Three learners, then a guardian. */
let students: BoardSession[];
let stops: (() => void)[];

const shown = (session: BoardSession) => {
  const { open, board } = session.getState();
  return { open, pages: board.pages, currentPageId: board.currentPageId };
};
const draw = (item: StrokeItem) =>
  tutor.change((board) => addItem(board, board.currentPageId, item));
const pageId = () => tutor.getState().board.currentPageId;
const itemIds = (session: BoardSession) => shown(session).pages[0].items.map(({ id }) => id);
const allow = async (index: number) => {
  tutor.setAllowed(`student-${index + 1}`, true);
  await settle();
};
const expectInStep = () =>
  students.forEach((student) => expect(shown(student)).toEqual(shown(tutor)));
let forgedId = 1000;
const forge = async (index: number, message: TutorMessage) => {
  await link.students[index].send(split(forgedId++, encodeMessage(message))[0]);
};

beforeEach(async () => {
  link = linkedTransports(["LEARNER", "LEARNER", "LEARNER", "GUARDIAN"]);
  tutor = new BoardSession(link.tutor, true);
  students = link.students.map((transport) => new BoardSession(transport, false));
  stops = [tutor, ...students].map((session) => session.start());
  await settle();
});
afterEach(() => stops.forEach((stop) => stop()));

describe("BoardSession", () => {
  it("shows students the board only while it is open, and keeps it between times", async () => {
    draw(stroke("a"));
    await settle();
    expect(shown(students[0]).open).toBe(false);
    tutor.open();
    await settle();
    expectInStep();
    tutor.close();
    await settle();
    expect(shown(students[0]).open).toBe(false);
    draw(stroke("b"));
    tutor.open();
    await settle();
    expect(shown(students[0]).pages[0].items).toHaveLength(2);
  });

  it("shows a stroke while it is being drawn, then the finished one in its place", async () => {
    tutor.open();
    tutor.setLive({ type: "item", item: stroke("a", 2) });
    await live();
    expect(students[0].getState().live).toEqual([{ type: "item", item: stroke("a", 2) }]);
    tutor.setLive({ type: "item", item: stroke("a", 5) });
    await live();
    expect(students[0].getState().live).toEqual([{ type: "item", item: stroke("a", 5) }]);
    expect(itemIds(students[0])).toEqual([]);
    draw(stroke("a", 6));
    tutor.setLive(null);
    await settle();
    expect(students[0].getState().live).toEqual([]);
    expect(shown(students[0]).pages[0].items).toEqual([stroke("a", 6)]);
  });

  it("takes back an abandoned stroke, and the laser", async () => {
    tutor.open();
    tutor.setLive({ type: "item", item: stroke("a", 2) });
    await live();
    tutor.setLive(null);
    await settle();
    expect(students[0].getState().live).toEqual([]);
    tutor.setLive({ type: "laser", at: { x: 0.5, y: 0.5 } });
    await live();
    expect(students[0].getState().live).toEqual([{ type: "laser", at: { x: 0.5, y: 0.5 } }]);
    tutor.setLive(null);
    await settle();
    expect(students[0].getState().live).toEqual([]);
  });

  it("uploads a page's image once for the whole class, when the tutor goes to it", async () => {
    tutor.open();
    await settle();
    const send = vi.spyOn(link.tutor, "send");
    const images = () => send.mock.calls.filter(([piece]) => piece[piece.length - 4] === 0xff);
    tutor.addImages([
      { image: jpeg(1), aspect: 1 },
      { image: jpeg(2), aspect: 1 },
    ]);
    await settle();
    const [first, one, two] = shown(tutor).pages.map((page) => page.id);
    students.forEach((student) =>
      expect(Array.from(student.getState().images.keys())).toEqual([one]),
    );
    expect(students[3].getState().images.get(one)).toMatchObject({ size: 4, type: "image/jpeg" });
    for (const id of [two, one, first, two]) {
      tutor.change((board) => goToPage(board, id));
      await settle();
    }
    expect(Array.from(students[0].getState().images.keys())).toEqual([one, two]);
    expect(images().map(([, to]) => to)).toEqual([undefined, undefined]);
  });

  it("gives only someone who comes back the board and its image", async () => {
    tutor.open();
    tutor.addImages([{ image: jpeg(1), aspect: 1 }]);
    await settle();
    // A learner and the guardian, who can't ask for it.
    for (const index of [0, 3]) {
      link.disconnect(index);
      tutor.change((board) => addPage(board, "lined"));
      tutor.change((board) => goToPage(board, board.pages[1].id));
      stops[index + 1]();
      students[index] = new BoardSession(link.students[index], false);
      stops[index + 1] = students[index].start();
      await settle();
      const send = vi.spyOn(link.tutor, "send");
      link.connect(index);
      await settle();
      expectInStep();
      expect(students[index].getState().images.size).toBe(1);
      expect(send.mock.calls.every(([, to]) => to?.join() === `student-${index + 1}`)).toBe(true);
      send.mockRestore();
    }
  });

  it("closes the students' boards when the tutor comes back without one", async () => {
    tutor.open();
    await settle();
    stops[0]();
    tutor = new BoardSession(link.tutor, true);
    stops[0] = tutor.start();
    await settle();
    expect(shown(students[0]).open).toBe(false);
  });
});

describe("students drawing", () => {
  beforeEach(async () => {
    tutor.open();
    draw(stroke("tutors"));
    await settle();
  });

  it("puts an allowed student's stroke on every board, and shows it as it is drawn", async () => {
    await allow(0);
    expect(students.map((student) => student.getState().canDraw)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    students[0].setLive({ type: "item", item: stroke("a", 3) });
    await live();
    expect(tutor.getState().live).toMatchObject([{ item: stroke("a", 3) }]);
    expect(students[1].getState().live).toMatchObject([{ item: stroke("a", 3) }]);
    expect(students[0].getState().live).toEqual([]);

    students[0].addOwn(pageId(), stroke("a", 4));
    students[0].setLive(null);
    const { board, own } = students[0].getState();
    expect(withOwnDrawing(board.pages[0], own).items).toHaveLength(2);
    await settle();
    expect(itemIds(tutor)).toEqual(["tutors", "a"]);
    expectInStep();
    expect(tutor.getState().live).toEqual([]);
    expect(students[1].getState().live).toEqual([]);
    expect(students[0].getState().own.added).toEqual([]);
  });

  it("shows several people drawing at once", async () => {
    await allow(0);
    await allow(1);
    tutor.setLive({ type: "item", item: stroke("t", 2) });
    students[0].setLive({ type: "item", item: stroke("a", 2) });
    students[1].setLive({ type: "item", item: stroke("b", 2) });
    await live();
    const ids = (session: BoardSession) =>
      session
        .getState()
        .live.map((one) => one.type === "item" && one.item.id)
        .sort();
    expect(ids(students[2])).toEqual(["a", "b", "t"]);
    expect(ids(students[0])).toEqual(["b", "t"]);
    expect(ids(tutor)).toEqual(["a", "b"]);
  });

  it("lets a student erase only their own strokes", async () => {
    await allow(0);
    students[0].addOwn(pageId(), stroke("a"));
    await settle();
    students[0].eraseOwn(pageId(), ["a", "tutors"]);
    await forge(0, { type: "item-remove", pageId: pageId(), itemIds: ["tutors"] });
    await settle();
    expect(itemIds(tutor)).toEqual(["tutors"]);
    expectInStep();
    expect(students[0].getState().own.erased.size).toBe(0);
  });

  it("leaves students' strokes out of the tutor's undo", async () => {
    await allow(0);
    students[0].addOwn(pageId(), stroke("a"));
    await settle();
    tutor.change(undo);
    await settle();
    expect(itemIds(tutor)).toEqual(["a"]);
    tutor.change((board) => clearPage(board, board.currentPageId));
    tutor.change(undo);
    await settle();
    expect(itemIds(tutor)).toEqual(["a"]);
    expectInStep();
  });

  it("stops a student in the middle of a stroke, on every screen", async () => {
    await allow(0);
    students[0].setLive({ type: "item", item: stroke("a", 3) });
    await live();
    tutor.stopAllDrawing();
    // Sent before they heard.
    students[0].addOwn(pageId(), stroke("a", 4));
    await settle();
    [tutor, ...students].forEach((session) => {
      const { board, own, live: drawings } = session.getState();
      expect(drawings).toEqual([]);
      expect(withOwnDrawing(board.pages[0], own).items).toHaveLength(1);
    });
    expect(students[0].getState().canDraw).toBe(false);
  });

  it("takes off the unfinished stroke of a student who leaves, and permission with it", async () => {
    await allow(0);
    students[0].setLive({ type: "item", item: stroke("a", 3) });
    await live();
    link.disconnect(0);
    await settle();
    expect(tutor.getState().live).toEqual([]);
    expect(students[1].getState().live).toEqual([]);
    expect(tutor.getState().learners).toHaveLength(2);
    link.connect(0);
    await settle();
    expect(tutor.getState().learners).toHaveLength(3);
    expect(tutor.getState().allowed.size).toBe(0);
    expect(students[0].getState().canDraw).toBe(false);
  });

  it("starts the next stroke afresh when the board was closed during one", async () => {
    await allow(0);
    students[0].setLive({ type: "item", item: stroke("a", 3) });
    await live();
    tutor.close();
    tutor.open();
    await settle();
    students[0].setLive({ type: "item", item: stroke("b", 2) });
    await live();
    expect(tutor.getState().live).toMatchObject([{ item: stroke("b", 2) }]);
  });

  const forgeries = (): TutorMessage[] => [
    { type: "close" },
    { type: "open", pages: [{ id: "x", background: "blank", aspect: 1 }], currentPageId: "x" },
    { type: "page-add", page: { id: "x", background: "blank", aspect: 1 }, index: 0 },
    { type: "page-delete", pageId: pageId() },
    { type: "laser", pageId: pageId(), at: { x: 0, y: 0 } },
    { type: "allow-draw", allowed: true },
    { type: "item-remove", pageId: pageId(), itemIds: ["tutors"] },
    { type: "item-add", pageId: pageId(), entries: [{ index: 0, item: stroke("tutors", 9) }] },
    {
      type: "item-add",
      pageId: pageId(),
      entries: [
        {
          index: 0,
          item: {
            id: "s",
            type: "shape",
            shape: "line",
            color: "#0f172a",
            width: 0.1,
            from: { x: 0, y: 0 },
            to: { x: 1, y: 1 },
          },
        },
      ],
    },
  ];
  const drawings = (): TutorMessage[] => [
    { type: "item-add", pageId: pageId(), entries: [{ index: 0, item: stroke("b") }] },
    { type: "stroke-points", pageId: pageId(), stroke: stroke("c") },
  ];

  it.each([
    ["a student who isn't allowed", 1, true],
    ["a guardian", 3, true],
    ["an allowed student", 0, false],
  ])("ignores what %s may not do, on every screen", async (_who, index, drawingToo) => {
    await allow(0);
    tutor.setAllowed("student-4", true); // The guardian.
    const before = [tutor, ...students].map((session) => session.getState());
    // To everyone, so the other students get it too.
    for (const message of [...forgeries(), ...(drawingToo ? drawings() : [])]) {
      await forge(index, message);
    }
    await settle();
    [tutor, ...students].forEach((session, at) => expect(session.getState()).toBe(before[at]));
  });

  it("doesn't let a student bring back an item the tutor could restore", async () => {
    await allow(0);
    tutor.change(undo);
    await settle();
    await forge(0, {
      type: "item-add",
      pageId: pageId(),
      entries: [{ index: 0, item: stroke("tutors") }],
    });
    await settle();
    expect(itemIds(tutor)).toEqual([]);
  });

  it("gives a student no say through the tutor's own functions", async () => {
    const before = students[0].getState();
    students[0].change(() => createBoard());
    students[0].open();
    students[0].close();
    students[0].addOwn(pageId(), stroke("x"));
    students[0].eraseOwn(pageId(), ["tutors"]);
    await settle();
    expect(students[0].getState()).toBe(before);
  });

  it("puts a saved board in place of this one for everyone, images included", async () => {
    tutor.open();
    tutor.addImages([{ image: jpeg(1), aspect: 1 }]);
    await settle();
    const { board, images } = tutor.getState();
    const imagePage = board.currentPageId;
    tutor.replace(addPage(createBoard(), "lined"), new Map());
    await settle();
    expectInStep();
    expect(tutor.getState().board.pages).toHaveLength(2);
    expect(students[0].getState().images.size).toBe(0);

    tutor.replace({ ...board, undo: [], redo: [] }, images);
    await settle();
    expectInStep();
    students.forEach((student) => expect(student.getState().images.has(imagePage)).toBe(true));
  });
});
