import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listenForBoardInput } from "./boardInput";

const handlers = {
  onStart: vi.fn(),
  onMove: vi.fn(),
  onEnd: vi.fn(),
  onCancel: vi.fn(),
  onZoom: vi.fn(),
};
let element: HTMLElement;
let stop: () => void;

function begin() {
  element = document.body.appendChild(document.createElement("div"));
  stop = listenForBoardInput(element, handlers);
}

function pointer(type: string, id: number, x: number, y: number, pointerType = "touch") {
  element.dispatchEvent(
    new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType, button: 0 }),
  );
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  stop();
  element.remove();
  vi.unstubAllGlobals();
});

describe("with pointer events", () => {
  beforeEach(begin);

  it("draws with one finger", () => {
    pointer("pointerdown", 1, 10, 20);
    pointer("pointermove", 1, 15, 25);
    pointer("pointerup", 1, 15, 25);
    expect(handlers.onStart).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(handlers.onMove).toHaveBeenCalledWith([{ x: 15, y: 25 }]);
    expect(handlers.onEnd).toHaveBeenCalledTimes(1);
  });

  it("cancels the stroke and zooms when a second finger lands", () => {
    pointer("pointerdown", 1, 0, 0);
    pointer("pointerdown", 2, 100, 0);
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
    pointer("pointermove", 2, 200, 0);
    expect(handlers.onZoom).toHaveBeenCalledWith({ x: 50, y: 0 }, { x: 100, y: 0 }, 2);
    pointer("pointerup", 2, 200, 0);
    pointer("pointermove", 1, 50, 50);
    pointer("pointerup", 1, 50, 50);
    expect(handlers.onMove).not.toHaveBeenCalled();
    expect(handlers.onEnd).not.toHaveBeenCalled();
    pointer("pointerdown", 3, 5, 5);
    expect(handlers.onStart).toHaveBeenCalledTimes(2);
  });

  it("ignores a palm while the stylus is drawing", () => {
    pointer("pointerdown", 1, 0, 0, "pen");
    pointer("pointerdown", 2, 100, 0, "touch");
    pointer("pointermove", 1, 5, 5, "pen");
    expect(handlers.onCancel).not.toHaveBeenCalled();
    expect(handlers.onMove).toHaveBeenCalledTimes(1);
  });

  it("lets the stylus take over from a palm that landed first", () => {
    pointer("pointerdown", 2, 100, 0, "touch");
    pointer("pointerdown", 1, 0, 0, "pen");
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
    expect(handlers.onStart).toHaveBeenLastCalledWith({ x: 0, y: 0 });
  });

  it("pans with the wheel and zooms with Ctrl", () => {
    element.dispatchEvent(new WheelEvent("wheel", { deltaX: 5, deltaY: 10 }));
    expect(handlers.onZoom).toHaveBeenLastCalledWith({ x: 0, y: 0 }, { x: -5, y: -10 }, 1);
    element.dispatchEvent(new WheelEvent("wheel", { deltaY: -10, ctrlKey: true }));
    expect(handlers.onZoom.mock.lastCall?.[2]).toBeGreaterThan(1);
  });
});

describe("without pointer events (iOS 12)", () => {
  beforeEach(() => {
    vi.stubGlobal("PointerEvent", undefined);
    begin();
  });

  function touch(type: string, identifier: number, clientX: number, clientY: number) {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { changedTouches: [{ identifier, clientX, clientY }] });
    element.dispatchEvent(event);
    return event;
  }

  it("draws with touch and stops the page scrolling", () => {
    touch("touchstart", 0, 1, 2);
    expect(touch("touchmove", 0, 3, 4).defaultPrevented).toBe(true);
    touch("touchend", 0, 3, 4);
    expect(handlers.onStart).toHaveBeenCalledWith({ x: 1, y: 2 });
    expect(handlers.onMove).toHaveBeenCalledWith([{ x: 3, y: 4 }]);
    expect(handlers.onEnd).toHaveBeenCalledTimes(1);
  });

  it("cancels the stroke when a second finger lands", () => {
    touch("touchstart", 0, 0, 0);
    touch("touchstart", 1, 10, 0);
    touch("touchmove", 1, 20, 0);
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
    expect(handlers.onZoom).toHaveBeenCalledTimes(1);
  });

  it("draws with a mouse", () => {
    element.dispatchEvent(new MouseEvent("mousedown", { clientX: 1, clientY: 1 }));
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 2, clientY: 2 }));
    window.dispatchEvent(new MouseEvent("mouseup"));
    expect(handlers.onMove).toHaveBeenCalledWith([{ x: 2, y: 2 }]);
    expect(handlers.onEnd).toHaveBeenCalledTimes(1);
  });
});
