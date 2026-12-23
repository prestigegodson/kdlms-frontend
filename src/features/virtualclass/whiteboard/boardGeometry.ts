import type { BoardItem, Point } from "./boardModel";

export const MAX_ZOOM = 5;
export const LINE_HEIGHT = 1.25;

export interface Size {
  width: number;
  height: number;
}

/** Where the page sits in the canvas: `scale` is the page's width in CSS pixels. */
export interface View {
  scale: number;
  x: number;
  y: number;
}

/** The whole page, centred, as large as fits. */
export function fitView(size: Size, aspect: number): View {
  const scale = Math.max(1, Math.min(size.width, size.height / aspect));
  return { scale, x: (size.width - scale) / 2, y: (size.height - scale * aspect) / 2 };
}

export function toPage(view: View, point: Point): Point {
  return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale };
}

export function toScreen(view: View, point: Point): Point {
  return { x: point.x * view.scale + view.x, y: point.y * view.scale + view.y };
}

/** Keeps the zoom between "whole page" and `MAX_ZOOM`, with no gap a larger page could fill. */
export function clampView(view: View, size: Size, aspect: number): View {
  const fit = fitView(size, aspect);
  const scale = Math.min(Math.max(view.scale, fit.scale), fit.scale * MAX_ZOOM);
  const place = (offset: number, length: number, room: number) =>
    length <= room ? (room - length) / 2 : Math.min(0, Math.max(room - length, offset));
  return {
    scale,
    x: place(view.x, scale, size.width),
    y: place(view.y, scale * aspect, size.height),
  };
}

/** Zooms by `factor` and pans, keeping what was under `from` under `to`. */
export function zoomAround(
  view: View,
  from: Point,
  to: Point,
  factor: number,
  size: Size,
  aspect: number,
): View {
  const fit = fitView(size, aspect).scale;
  const scale = Math.min(Math.max(view.scale * factor, fit), fit * MAX_ZOOM);
  const anchor = toPage(view, from);
  return clampView({ scale, x: to.x - anchor.x * scale, y: to.y - anchor.y * scale }, size, aspect);
}

export function clampToPage(point: Point, aspect: number): Point {
  const round = (value: number) => Math.round(value * 10000) / 10000;
  return {
    x: round(Math.min(1, Math.max(0, point.x))),
    y: round(Math.min(aspect, Math.max(0, point.y))),
  };
}

export function distance(a: Point, b: Point): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, a);
  const t = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy });
}

function nearPath(point: Point, path: Point[], reach: number): boolean {
  if (path.length === 1) return distance(point, path[0]) <= reach;
  return path.some(
    (corner, index) => index > 0 && distanceToSegment(point, path[index - 1], corner) <= reach,
  );
}

/** The shape's outline as straight segments. */
function outline(item: Extract<BoardItem, { type: "shape" }>): Point[] {
  const { from, to } = item;
  switch (item.shape) {
    case "line":
    case "arrow":
      return [from, to];
    case "rectangle":
      return [from, { x: to.x, y: from.y }, to, { x: from.x, y: to.y }, from];
    case "ellipse": {
      const steps = 48;
      return Array.from({ length: steps + 1 }, (_, step) => {
        const angle = (step / steps) * Math.PI * 2;
        return {
          x: (from.x + to.x) / 2 + (Math.abs(to.x - from.x) / 2) * Math.cos(angle),
          y: (from.y + to.y) / 2 + (Math.abs(to.y - from.y) / 2) * Math.sin(angle),
        };
      });
    }
  }
}

/** Whether an eraser of this radius at `point` touches what the item draws. */
export function hitsItem(item: BoardItem, point: Point, radius: number): boolean {
  switch (item.type) {
    case "stroke":
      return nearPath(point, item.points, radius + item.width / 2);
    case "shape":
      return nearPath(point, outline(item), radius + item.width / 2);
    case "text":
      return (
        point.x >= item.at.x - radius &&
        point.x <= item.at.x + item.width + radius &&
        point.y >= item.at.y - radius &&
        point.y <= item.at.y + item.lines.length * item.size * LINE_HEIGHT + radius
      );
  }
}

/** Breaks text at spaces to fit `maxWidth`, splitting a word only when it is too long by itself. */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const joined = line === "" ? word : `${line} ${word}`;
      if (measure(joined) <= maxWidth) {
        line = joined;
        continue;
      }
      if (line !== "") lines.push(line);
      line = "";
      for (const character of word) {
        if (line !== "" && measure(line + character) > maxWidth) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}
