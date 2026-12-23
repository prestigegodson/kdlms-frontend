import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { LINE_HEIGHT, toScreen, type View } from "./boardGeometry";
import type { Point } from "./boardModel";
import { BOARD_FONT } from "./drawBoard";

/** iOS zooms the whole page in when a text box smaller than this takes focus. */
const MIN_FONT_PX = 16;

interface BoardTextEditorProps {
  at: Point;
  size: number;
  color: string;
  view: View;
  /** Called once, with an empty string if the text was abandoned. */
  onDone: (text: string) => void;
}

/** The text box over the board while typing. Finishes on a tap anywhere else; Escape abandons it. */
export function BoardTextEditor({ at, size, color, view, onDone }: BoardTextEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);

  function finish(text: string) {
    if (done.current) return;
    done.current = true;
    onDone(text);
  }

  const finishOutside = useEffectEvent((event: Event) => {
    if (ref.current && event.target !== ref.current) finish(ref.current.value);
  });

  // Mount runs inside the tap that opened the box (see BoardCanvas), which iOS needs for focus.
  useLayoutEffect(() => ref.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    // Blur isn't enough: tapping a button on iOS leaves the text box focused.
    const listener = (event: Event) => finishOutside(event);
    const types = ["pointerdown", "touchstart", "mousedown"];
    types.forEach((type) => document.addEventListener(type, listener, true));
    return () => types.forEach((type) => document.removeEventListener(type, listener, true));
  }, []);

  const wanted = size * view.scale;
  const font = Math.max(MIN_FONT_PX, wanted);
  const shrink = wanted / font;
  const { x, y } = toScreen(view, at);

  return (
    <textarea
      ref={ref}
      aria-label="Text"
      rows={1}
      onInput={({ currentTarget }) => {
        currentTarget.style.height = "auto";
        currentTarget.style.height = `${currentTarget.scrollHeight}px`;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") finish("");
      }}
      onBlur={(event) => finish(event.currentTarget.value)}
      className="absolute m-0 resize-none overflow-hidden border-0 bg-white/70 p-0"
      style={{
        left: x,
        top: y,
        width: ((1 - at.x) * view.scale) / shrink,
        color,
        fontFamily: BOARD_FONT,
        fontSize: font,
        lineHeight: LINE_HEIGHT,
        transform: `scale(${shrink})`,
        transformOrigin: "0 0",
      }}
    />
  );
}
