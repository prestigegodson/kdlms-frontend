import { LINE_HEIGHT } from "./boardGeometry";
import type { BoardItem, BoardPage, Point, ShapeItem, StrokeItem, TextItem } from "./boardModel";

export const BOARD_FONT = '"Inter Variable", system-ui, sans-serif';

const RULE_COLOR = "#cbd5e1";
const LINED_GAP = 1 / 22;
const SQUARED_GAP = 1 / 30;
/** Browsers handle fonts of a fraction of a pixel badly, so text is laid out this much larger. */
const TEXT_SCALE = 1000;
/** Where Inter's baseline falls in a line, as a fraction of the font size: matches the text box. */
const BASELINE = 0.989;

/** Everything here draws in page units: the caller scales the context so the page is 1 wide. */
export function drawBackground(
  ctx: CanvasRenderingContext2D,
  page: BoardPage,
  image: HTMLImageElement | null,
) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 1, page.aspect);
  if (page.background === "image") {
    // White until the image is ready.
    if (image) ctx.drawImage(image, 0, 0, 1, page.aspect);
    return;
  }
  if (page.background === "blank") return;
  const gap = page.background === "lined" ? LINED_GAP : SQUARED_GAP;
  ctx.beginPath();
  for (let y = gap; y < page.aspect; y += gap) {
    ctx.moveTo(0, y);
    ctx.lineTo(1, y);
  }
  if (page.background === "squared") {
    for (let x = gap; x < 1; x += gap) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, page.aspect);
    }
  }
  ctx.strokeStyle = RULE_COLOR;
  ctx.lineWidth = 0.001;
  ctx.stroke();
}

export function drawItem(ctx: CanvasRenderingContext2D, item: BoardItem) {
  ctx.save();
  ctx.strokeStyle = item.color;
  ctx.fillStyle = item.color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (item.type === "stroke") drawStroke(ctx, item);
  else if (item.type === "shape") drawShape(ctx, item);
  else drawText(ctx, item);
  ctx.restore();
}

function drawStroke(ctx: CanvasRenderingContext2D, { points, width, highlighter }: StrokeItem) {
  if (highlighter) ctx.globalAlpha = 0.35;
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0].x, points[0].y, width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.lineWidth = width;
  ctx.moveTo(points[0].x, points[0].y);
  // Curves through the midpoints, so a fast stroke isn't a row of straight lines.
  for (let index = 1; index < points.length - 1; index++) {
    const point = points[index];
    const next = points[index + 1];
    ctx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function drawShape(ctx: CanvasRenderingContext2D, { shape, width, from, to }: ShapeItem) {
  ctx.lineWidth = width;
  ctx.beginPath();
  switch (shape) {
    case "rectangle":
      ctx.rect(from.x, from.y, to.x - from.x, to.y - from.y);
      break;
    case "ellipse":
      ctx.ellipse(
        (from.x + to.x) / 2,
        (from.y + to.y) / 2,
        Math.abs(to.x - from.x) / 2,
        Math.abs(to.y - from.y) / 2,
        0,
        0,
        Math.PI * 2,
      );
      break;
    case "arrow":
      drawArrowHead(ctx, from, to, width);
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      break;
    case "line":
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      break;
  }
  ctx.stroke();
}

function drawArrowHead(ctx: CanvasRenderingContext2D, from: Point, to: Point, width: number) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = 0.015 + width * 3;
  for (const side of [-1, 1]) {
    const direction = angle + side * (Math.PI / 7);
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - length * Math.cos(direction), to.y - length * Math.sin(direction));
  }
}

function drawText(ctx: CanvasRenderingContext2D, { at, size, lines }: TextItem) {
  ctx.translate(at.x, at.y);
  ctx.scale(1 / TEXT_SCALE, 1 / TEXT_SCALE);
  ctx.font = `${size * TEXT_SCALE}px ${BOARD_FONT}`;
  lines.forEach((line, index) =>
    ctx.fillText(line, 0, (index * LINE_HEIGHT + BASELINE) * size * TEXT_SCALE),
  );
}

/** The width text will be drawn at, in page units. */
export function measureText(ctx: CanvasRenderingContext2D, text: string, size: number): number {
  ctx.save();
  ctx.font = `${size * TEXT_SCALE}px ${BOARD_FONT}`;
  const { width } = ctx.measureText(text);
  ctx.restore();
  return width / TEXT_SCALE;
}
