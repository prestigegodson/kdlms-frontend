import { Maximize } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { loadImage } from "@/utils/compressImage";
import {
  clampToPage,
  clampView,
  distance,
  fitView,
  hitsItem,
  LINE_HEIGHT,
  type Size,
  toPage,
  type View,
  wrapText,
  zoomAround,
} from "./boardGeometry";
import { listenForBoardInput } from "./boardInput";
import type { BoardItem, BoardPage, Point } from "./boardModel";
import type { LiveDrawing } from "./boardSession";
import { BoardTextEditor } from "./BoardTextEditor";
import { DEFAULT_COLOR, type Thickness, THICKNESSES, type Tool } from "./boardTools";
import { drawBackground, drawItem, measureText } from "./drawBoard";

const ERASER_PX = 12;
const LASER_PX = 6;
const MIN_SHAPE = 0.005;
/** Text can't start closer to the right edge than this, or there would be no room to type. */
const MAX_TEXT_X = 0.85;
const NOBODY: readonly LiveDrawing[] = [];

interface BoardCanvasProps {
  page: BoardPage;
  /** The JPEG of an "image" page. */
  image?: Blob;
  /** Without a tool the page can only be looked at and zoomed. */
  tool?: Tool;
  color?: string;
  thickness?: Thickness;
  onAdd?: (item: BoardItem) => void;
  onErase?: (itemIds: string[]) => void;
  /** The stroke or laser with each movement, then `null`. A finished stroke goes to `onAdd` first. */
  onLive?: (live: LiveDrawing | null) => void;
  /** Other people's drawings in progress. */
  live?: readonly LiveDrawing[];
  /** The only items the eraser may touch. All of them when left out. */
  erasable?: ReadonlySet<string>;
}

/** What the finger, stylus or mouse is doing now. Kept out of React state: it changes per movement. */
type Gesture =
  | { type: "item"; item: BoardItem }
  | { type: "erase"; at: Point; ids: string[] }
  | { type: "laser"; at: Point }
  | { type: "text"; at: Point };

/**
 * One page of the board. Finished items are on the lower canvas and the current gesture on the
 * upper one, so drawing never repaints the page. Give it the page's id as `key`: zoom and
 * half-finished work belong to one page.
 */
export function BoardCanvas({
  page,
  image,
  tool,
  color = DEFAULT_COLOR,
  thickness = THICKNESSES[1],
  onAdd,
  onErase,
  onLive,
  live = NOBODY,
  erasable,
}: BoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef(0);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  /** `null` shows the whole page. */
  const [zoomed, setZoomed] = useState<View | null>(null);
  /** Touched by the eraser in the current gesture; removed from the board when it ends. */
  const [erased, setErased] = useState<string[]>([]);
  const [textAt, setTextAt] = useState<Point | null>(null);
  const [fontsLoaded, setFontsLoaded] = useState(0);
  const [background, setBackground] = useState<HTMLImageElement | null>(null);

  const view = zoomed ? clampView(zoomed, size, page.aspect) : fitView(size, page.aspect);
  const { scale, x: viewX, y: viewY } = view;

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => setSize({ width: container.clientWidth, height: container.clientHeight });
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(container);
      return () => observer.disconnect();
    }
    // iOS 12 has no ResizeObserver.
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    // Text drawn before its font arrived used a fallback one.
    const fonts = document.fonts as FontFaceSet | undefined;
    const redraw = () => setFontsLoaded((count) => count + 1);
    fonts?.addEventListener?.("loadingdone", redraw);
    return () => fonts?.removeEventListener?.("loadingdone", redraw);
  }, []);

  useEffect(() => {
    if (!image) return;
    let cancelled = false;
    loadImage(image).then(
      (loaded) => {
        if (!cancelled) setBackground(loaded);
      },
      () => undefined, // Our own JPEG, so it opens; if not, the page stays white.
    );
    return () => {
      cancelled = true;
    };
  }, [image]);

  useLayoutEffect(() => {
    const ctx = prepare(pageCanvasRef.current, size, { scale, x: viewX, y: viewY });
    if (!ctx) return;
    drawBackground(ctx, page, background);
    clipToPage(ctx, page.aspect);
    for (const item of page.items) {
      if (!erased.includes(item.id)) drawItem(ctx, item);
    }
    ctx.restore();
  }, [page, size, scale, viewX, viewY, erased, fontsLoaded, background]);

  const drawLive = useEffectEvent(() => {
    const ctx = prepare(liveCanvasRef.current, size, view);
    if (!ctx) return;
    // Without a tool the gesture is over, though the finger may still be down.
    const own = tool ? gesture.current : null;
    for (const current of own ? [...live, own] : live) {
      if (current.type === "item") {
        clipToPage(ctx, page.aspect);
        drawItem(ctx, current.item);
        ctx.restore();
      } else if (current.type === "erase") {
        ctx.beginPath();
        ctx.arc(current.at.x, current.at.y, ERASER_PX / view.scale, 0, Math.PI * 2);
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 1.5 / view.scale;
        ctx.stroke();
      } else if (current.type === "laser") {
        ctx.beginPath();
        ctx.arc(current.at.x, current.at.y, LASER_PX / view.scale, 0, Math.PI * 2);
        ctx.fillStyle = "#ef4444";
        ctx.shadowColor = "#ef4444";
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
  });

  useLayoutEffect(() => drawLive(), [live, tool, size, scale, viewX, viewY]);

  const reportLive = useEffectEvent(() => {
    const current = gesture.current;
    if (current?.type === "laser") onLive?.({ type: "laser", at: current.at });
    else if (current?.type === "item" && current.item.type === "stroke") {
      onLive?.({ type: "item", item: current.item });
    }
  });

  const erase = useEffectEvent((current: Extract<Gesture, { type: "erase" }>, to: Point) => {
    // Check along the way too, so a quick swipe doesn't skip over things.
    const radius = ERASER_PX / view.scale;
    const steps = Math.max(1, Math.ceil(distance(current.at, to) / radius));
    const from = current.at;
    const found = new Set(current.ids);
    for (let step = 1; step <= steps; step++) {
      const at = {
        x: from.x + ((to.x - from.x) * step) / steps,
        y: from.y + ((to.y - from.y) * step) / steps,
      };
      for (const item of page.items) {
        if (erasable && !erasable.has(item.id)) continue;
        if (!found.has(item.id) && hitsItem(item, at, radius)) found.add(item.id);
      }
    }
    current.at = to;
    if (found.size > current.ids.length) {
      current.ids = Array.from(found);
      setErased(current.ids);
    }
  });

  const start = useEffectEvent((screenPoint: Point) => {
    if (!tool) return;
    const raw = toPage(view, screenPoint);
    const at = clampToPage(raw, page.aspect);
    // A tap on the grey area around the page does nothing.
    if (distance(raw, at) > ERASER_PX / view.scale) return;
    const id = crypto.randomUUID();
    switch (tool) {
      case "pen":
      case "highlighter":
        gesture.current = {
          type: "item",
          item: {
            id,
            type: "stroke",
            highlighter: tool === "highlighter",
            color,
            width: thickness[tool],
            points: [at],
          },
        };
        break;
      case "eraser": {
        const current: Gesture = { type: "erase", at, ids: [] };
        gesture.current = current;
        erase(current, at);
        break;
      }
      case "text":
        gesture.current = { type: "text", at };
        break;
      case "laser":
        gesture.current = { type: "laser", at };
        break;
      default:
        gesture.current = {
          type: "item",
          item: { id, type: "shape", shape: tool, color, width: thickness.pen, from: at, to: at },
        };
    }
    reportLive();
  });

  const move = useEffectEvent((screenPoints: Point[]) => {
    const current = gesture.current;
    if (!current) return;
    for (const screenPoint of screenPoints) {
      const at = clampToPage(toPage(view, screenPoint), page.aspect);
      if (current.type === "erase") {
        erase(current, at);
      } else if (current.type !== "item") {
        current.at = at;
      } else if (current.item.type === "shape") {
        current.item.to = at;
      } else if (current.item.type === "stroke") {
        const { points } = current.item;
        if (distance(points[points.length - 1], at) * view.scale >= 1) points.push(at);
      }
    }
    reportLive();
  });

  const end = useEffectEvent(() => {
    const current = gesture.current;
    gesture.current = null;
    if (current?.type === "item") {
      const { item } = current;
      if (item.type !== "shape" || distance(item.from, item.to) >= MIN_SHAPE) onAdd?.(item);
    } else if (current?.type === "erase") {
      if (current.ids.length > 0) onErase?.(current.ids);
      setErased([]);
    } else if (current?.type === "text") {
      const { x, y } = current.at;
      // Now rather than later: iOS opens the keyboard only from inside the tap itself.
      flushSync(() =>
        setTextAt({
          x: Math.min(x, MAX_TEXT_X),
          y: Math.max(0, Math.min(y, page.aspect) - (thickness.text * LINE_HEIGHT) / 2),
        }),
      );
    }
    onLive?.(null);
  });

  const cancel = useEffectEvent(() => {
    gesture.current = null;
    setErased([]);
    onLive?.(null);
  });

  const zoom = useEffectEvent((from: Point, to: Point, factor: number) => {
    setZoomed((previous) =>
      zoomAround(previous ?? fitView(size, page.aspect), from, to, factor, size, page.aspect),
    );
  });

  useEffect(() => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return;
    // However many movements arrive, the canvas is painted once per frame.
    const repaint = () => {
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        drawLive();
      });
    };
    const stop = listenForBoardInput(canvas, {
      onStart: (point) => {
        start(point);
        repaint();
      },
      onMove: (points) => {
        move(points);
        repaint();
      },
      onEnd: () => {
        end();
        repaint();
      },
      onCancel: () => {
        cancel();
        repaint();
      },
      onZoom: (from, to, factor) => zoom(from, to, factor),
    });
    return () => {
      stop();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);

  function finishText(at: Point, typed: string) {
    setTextAt(null);
    const text = typed.replace(/\s+$/, "");
    const ctx = pageCanvasRef.current?.getContext("2d");
    if (!text || !ctx) return;
    const measure = (line: string) => measureText(ctx, line, thickness.text);
    const lines = wrapText(text, 1 - at.x, measure);
    const height = lines.length * thickness.text * LINE_HEIGHT;
    onAdd?.({
      id: crypto.randomUUID(),
      type: "text",
      color,
      size: thickness.text,
      at: clampToPage({ x: at.x, y: Math.min(at.y, page.aspect - height) }, page.aspect),
      lines,
      width: Math.max(...lines.map(measure)),
    });
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-slate-200">
      <canvas ref={pageCanvasRef} className="absolute inset-0 h-full w-full" />
      <canvas
        ref={liveCanvasRef}
        role="img"
        aria-label="Whiteboard page"
        className={`absolute inset-0 h-full w-full touch-none select-none ${
          !tool ? "" : tool === "text" ? "cursor-text" : "cursor-crosshair"
        }`}
      />
      {textAt && (
        <BoardTextEditor
          key={`${textAt.x},${textAt.y}`}
          at={textAt}
          size={thickness.text}
          color={color}
          view={view}
          onDone={(text) => finishText(textAt, text)}
        />
      )}
      {scale > fitView(size, page.aspect).scale && (
        <button
          type="button"
          onClick={() => setZoomed(null)}
          className="absolute bottom-3 right-3 inline-flex min-h-11 items-center gap-2 rounded-control bg-slate-900/80 px-3 text-sm font-medium text-white"
        >
          <Maximize className="h-4 w-4" aria-hidden="true" /> Fit page
        </button>
      )}
    </div>
  );
}

/** Clears the canvas and scales it so the page is 1 wide. `null` where canvas isn't available. */
function prepare(
  canvas: HTMLCanvasElement | null,
  size: Size,
  view: View,
): CanvasRenderingContext2D | null {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return null;
  // Sharper than 2x isn't visible, and costs memory that old tablets don't have.
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(size.width * ratio);
  const height = Math.round(size.height * ratio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const scale = view.scale * ratio;
  ctx.setTransform(scale, 0, 0, scale, view.x * ratio, view.y * ratio);
  return ctx;
}

/** Undo with `restore`. */
function clipToPage(ctx: CanvasRenderingContext2D, aspect: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 1, aspect);
  ctx.clip();
}
