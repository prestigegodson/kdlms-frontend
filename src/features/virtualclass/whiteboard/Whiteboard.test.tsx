import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addItem, addPage, MAX_PAGES } from "./boardModel";
import { BoardSession } from "./boardSession";
import { linkedTransports } from "./linkedTransports";
import { Whiteboard } from "./Whiteboard";

/** jsdom has no canvas; any method works, and text is 10px a character at the 1000px scale. */
const ctx = new Proxy({} as Record<string, unknown>, {
  get: (target, key: string) =>
    key === "measureText"
      ? (text: string) => ({ width: text.length * 10 })
      : (target[key] ?? (target[key] = vi.fn())),
});

function drag(...points: [number, number][]) {
  const canvas = screen.getByRole("img", { name: "Whiteboard page" });
  const send = (type: string, [clientX, clientY]: [number, number]) =>
    act(() => {
      canvas.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 1, clientX, clientY, button: 0 }),
      );
    });
  send("pointerdown", points[0]);
  points.slice(1).forEach((point) => send("pointermove", point));
  send("pointerup", points[points.length - 1]);
}

function renderBoard() {
  const session = new BoardSession(linkedTransports().tutor, true);
  render(<Whiteboard session={session} />);
}

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});

describe("Whiteboard", () => {
  it("selects tools", async () => {
    const user = userEvent.setup();
    renderBoard();
    expect(button("Pen")).toHaveAttribute("aria-pressed", "true");
    await user.click(button("Ellipse"));
    expect(button("Pen")).toHaveAttribute("aria-pressed", "false");
    expect(button("Ellipse")).toHaveAttribute("aria-pressed", "true");
  });

  it("draws, undoes and redoes", async () => {
    const user = userEvent.setup();
    renderBoard();
    expect(button("Undo")).toBeDisabled();
    expect(button("Clear page")).toBeDisabled();
    drag([100, 100], [200, 200]);
    expect(button("Clear page")).toBeEnabled();
    await user.click(button("Undo"));
    expect(button("Clear page")).toBeDisabled();
    expect(button("Undo")).toBeDisabled();
    await user.click(button("Redo"));
    expect(button("Clear page")).toBeEnabled();
    expect(button("Redo")).toBeDisabled();
  });

  it("erases everything a quick swipe crosses, as one step", async () => {
    const user = userEvent.setup();
    renderBoard();
    drag([200, 100], [200, 500]);
    drag([400, 100], [400, 500]);
    await user.click(button("Eraser"));
    drag([100, 300], [600, 300]);
    expect(button("Clear page")).toBeDisabled();
    await user.click(button("Undo"));
    expect(button("Clear page")).toBeEnabled();
  });

  it("doesn't add a shape for a tap, or anything for the laser", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(button("Rectangle"));
    drag([100, 100]);
    await user.click(button("Laser pointer"));
    drag([100, 100], [200, 200]);
    expect(button("Undo")).toBeDisabled();
  });

  it("adds typed text once, when something else is tapped", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(button("Text"));
    drag([100, 100]);
    const box = screen.getByRole("textbox", { name: "Text" });
    expect(box).toHaveFocus();
    await user.type(box, "2 + 2");
    await user.click(button("Pen"));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await user.click(button("Undo"));
    expect(button("Undo")).toBeDisabled();
  });

  it("keeps typed text when moving to another page", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(button("Text"));
    drag([100, 100]);
    await user.type(screen.getByRole("textbox"), "hello");
    await user.click(button("Add blank page"));
    expect(button("Clear page")).toBeDisabled();
    await user.click(button("Page 1"));
    expect(button("Clear page")).toBeEnabled();
  });

  it("drops abandoned text", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(button("Text"));
    drag([100, 100]);
    await user.type(screen.getByRole("textbox"), "oops{Escape}");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(button("Undo")).toBeDisabled();
  });

  it("adds pages, and asks before deleting one", async () => {
    const user = userEvent.setup();
    renderBoard();
    expect(button("Delete page")).toBeDisabled();
    await user.click(button("Add lined page"));
    expect(button("Page 2")).toHaveAttribute("aria-current", "page");
    await user.click(button("Delete page"));
    const dialog = screen.getByRole("dialog", { name: "Delete page 2?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(button("Page 2")).toBeInTheDocument();
    await user.click(button("Delete page"));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Delete page" }),
    );
    expect(screen.queryByRole("button", { name: "Page 2" })).not.toBeInTheDocument();
    expect(button("Page 1")).toHaveAttribute("aria-current", "page");
  });

  it("stops at the page limit", () => {
    renderBoard();
    for (let count = 1; count < MAX_PAGES; count++) act(() => button("Add blank page").click());
    expect(button("Add blank page")).toBeDisabled();
    expect(screen.getByText(`${MAX_PAGES} page limit`)).toBeInTheDocument();
  });
});

describe("Whiteboard for a student", () => {
  function setup() {
    const link = linkedTransports(["LEARNER", "GUARDIAN"]);
    const tutor = new BoardSession(link.tutor, true);
    const student = new BoardSession(link.students[0], false);
    const guardian = new BoardSession(link.students[1], false);
    const stops = [tutor, student, guardian].map((session) => session.start());
    act(() => tutor.open());
    return { tutor, student, stop: () => stops.forEach((stop) => stop()) };
  }
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  it("follows the tutor and can't draw", async () => {
    const { tutor, student, stop } = setup();
    render(<Whiteboard session={student} />);
    act(() => tutor.change((board) => addPage(board, "blank")));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    await settle();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    const before = student.getState();
    drag([100, 100], [200, 200]);
    expect(student.getState()).toBe(before);
    act(stop);
  });

  it("gets a pen, highlighter and own-stroke eraser once allowed", async () => {
    const { tutor, student, stop } = setup();
    act(() =>
      tutor.change((board) =>
        addItem(board, board.currentPageId, {
          id: "tutors",
          type: "stroke",
          highlighter: false,
          color: "#0f172a",
          width: 0.004,
          points: [
            { x: 0.2, y: 0.1 },
            { x: 0.2, y: 0.6 },
          ],
        }),
      ),
    );
    render(<Whiteboard session={student} />);
    act(() => tutor.setAllowed("student-1", true));
    expect(await screen.findByRole("toolbar")).toBeInTheDocument();
    for (const name of ["Text", "Undo", "Clear page", "Who can draw", "Add blank page"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    const items = () => tutor.getState().board.pages[0].items;
    drag([400, 100], [400, 500]);
    await settle();
    expect(items()).toHaveLength(2);
    act(() => button("Eraser").click());
    drag([50, 300], [700, 300]);
    await settle();
    expect(items().map(({ id }) => id)).toEqual(["tutors"]);
    act(() => tutor.stopAllDrawing());
    await settle();
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
    act(stop);
  });

  it("lets the tutor choose among learners, not guardians", async () => {
    const user = userEvent.setup();
    const { tutor, stop } = setup();
    render(<Whiteboard session={tutor} />);
    await user.click(button("Who can draw"));
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    await user.click(screen.getByRole("switch", { name: "Student 1" }));
    expect(tutor.getState().allowed.has("student-1")).toBe(true);
    await user.click(button("Stop all drawing"));
    expect(screen.getByRole("switch")).not.toBeChecked();
    act(stop);
  });
});
