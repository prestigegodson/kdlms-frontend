import type { Point } from "./boardModel";

/** Points are in CSS pixels from the element's top-left corner. */
export interface BoardInputHandlers {
  onStart: (point: Point) => void;
  onMove: (points: Point[]) => void;
  onEnd: () => void;
  /** The gesture turned out not to be drawing, such as when a second finger lands. */
  onCancel: () => void;
  /** Zoom by `factor` and pan, so what was under `from` ends up under `to`. */
  onZoom: (from: Point, to: Point, factor: number) => void;
}

type Kind = "pen" | "touch" | "mouse";

/**
 * Turns pointer events into drawing (one finger, stylus or mouse) and zooming (two fingers, or the
 * wheel). iOS 12 has no pointer events, so touch and mouse events stand in there. Returns a
 * function that stops listening.
 */
export function listenForBoardInput(
  element: HTMLElement,
  handlers: BoardInputHandlers,
): () => void {
  const contacts = new Map<number, { kind: Kind; point: Point }>();
  let drawing: number | null = null;
  const cleanups: (() => void)[] = [];

  const local = (event: { clientX: number; clientY: number }): Point => {
    const rect = element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function down(id: number, kind: Kind, point: Point) {
    const penDrawing = drawing !== null && contacts.get(drawing)?.kind === "pen";
    // A palm resting on the screen while the stylus writes.
    if (penDrawing && kind === "touch") return;
    if (kind === "pen") {
      if (drawing !== null) handlers.onCancel();
      contacts.clear();
    }
    contacts.set(id, { kind, point });
    if (contacts.size === 1) {
      drawing = id;
      handlers.onStart(point);
    } else if (drawing !== null) {
      drawing = null;
      handlers.onCancel();
    }
  }

  function move(id: number, points: Point[]) {
    const contact = contacts.get(id);
    if (!contact || points.length === 0) return;
    const before = pinch();
    contact.point = points[points.length - 1];
    if (drawing === id) {
      handlers.onMove(points);
      return;
    }
    const after = pinch();
    if (before && after) {
      handlers.onZoom(before.middle, after.middle, after.spread / before.spread);
    }
  }

  function up(id: number, cancelled: boolean) {
    // After a pinch the finger still down doesn't start drawing: `drawing` stays null.
    if (!contacts.delete(id) || drawing !== id) return;
    drawing = null;
    if (cancelled) handlers.onCancel();
    else handlers.onEnd();
  }

  function pinch(): { middle: Point; spread: number } | null {
    if (contacts.size !== 2) return null;
    const [a, b] = Array.from(contacts.values(), ({ point }) => point);
    return {
      middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      spread: Math.max(1, Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)),
    };
  }

  function listen<K extends keyof WindowEventMap>(
    target: HTMLElement | Window,
    type: K,
    listener: (event: WindowEventMap[K]) => void,
  ) {
    // Not passive, so the listener can stop the page scrolling.
    const options: AddEventListenerOptions = { passive: false };
    target.addEventListener(type, listener as EventListener, options);
    cleanups.push(() => target.removeEventListener(type, listener as EventListener, options));
  }

  if (typeof window.PointerEvent === "function") {
    listen(element, "pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      down(event.pointerId, kindOf(event), local(event));
      // Last, as it throws if the pointer has already gone.
      element.setPointerCapture?.(event.pointerId);
    });
    listen(element, "pointermove", (event) => {
      if (!contacts.has(event.pointerId)) return;
      const steps = event.getCoalescedEvents?.() ?? [];
      move(event.pointerId, (steps.length > 0 ? steps : [event]).map(local));
    });
    listen(element, "pointerup", (event) => up(event.pointerId, false));
    listen(element, "pointercancel", (event) => up(event.pointerId, true));
    // Safari still sends these, which would scroll the page or take focus from the text box.
    listen(element, "touchstart", (event) => event.preventDefault());
    listen(element, "mousedown", (event) => event.preventDefault());
  } else {
    const MOUSE = -1;
    const eachTouch = (event: TouchEvent, act: (touch: Touch) => void) => {
      event.preventDefault();
      Array.from(event.changedTouches).forEach(act);
    };
    listen(element, "touchstart", (event) =>
      eachTouch(event, (touch) => down(touch.identifier, "touch", local(touch))),
    );
    listen(element, "touchmove", (event) =>
      eachTouch(event, (touch) => move(touch.identifier, [local(touch)])),
    );
    listen(element, "touchend", (event) =>
      eachTouch(event, (touch) => up(touch.identifier, false)),
    );
    listen(element, "touchcancel", (event) =>
      eachTouch(event, (touch) => up(touch.identifier, true)),
    );
    listen(element, "mousedown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      down(MOUSE, "mouse", local(event));
    });
    listen(window, "mousemove", (event) => move(MOUSE, [local(event)]));
    listen(window, "mouseup", () => up(MOUSE, false));
  }

  listen(element, "wheel", (event) => {
    event.preventDefault();
    if (drawing !== null) return;
    const point = local(event);
    // Firefox reports lines rather than pixels.
    const unit = event.deltaMode === 1 ? 16 : 1;
    if (event.ctrlKey || event.metaKey) {
      const amount = Math.max(-50, Math.min(50, event.deltaY * unit));
      handlers.onZoom(point, point, Math.exp(-amount * 0.01));
    } else {
      const to = { x: point.x - event.deltaX * unit, y: point.y - event.deltaY * unit };
      handlers.onZoom(point, to, 1);
    }
  });

  return () => cleanups.forEach((cleanup) => cleanup());
}

function kindOf(event: PointerEvent): Kind {
  return event.pointerType === "pen" || event.pointerType === "touch" ? event.pointerType : "mouse";
}
