import { type KeyboardEvent, type MouseEvent, useState } from "react";
import { aroundCentre, type GridAxes, type GridPoint, pointLabel, pointText } from "./config";

const CELL = 10;
const MARGIN = 8;

const TONES = {
  plain: "fill-brand-600",
  correct: "fill-green-600",
  wrong: "fill-red-600",
  /** One that should have been plotted. */
  missed: "fill-white stroke-green-600",
};

export interface GridMark extends GridPoint {
  tone?: keyof typeof TONES;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

function range(min: number, max: number): number[] {
  return Array.from({ length: max - min + 1 }, (_, index) => min + index);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Whole-number axes with points on them. `onPick` makes it take taps, or the arrow keys and Enter. */
export function PointGrid({
  axes,
  marks,
  join,
  label,
  onPick,
}: {
  axes: GridAxes;
  marks: GridMark[];
  join: boolean;
  label: string;
  onPick?: (point: GridPoint) => void;
}) {
  const { xMin, xMax, yMin, yMax } = axes;
  const [cursor, setCursor] = useState<GridPoint | null>(null);
  const width = (xMax - xMin) * CELL + 2 * MARGIN;
  const height = (yMax - yMin) * CELL + 2 * MARGIN;
  const left = (x: number) => MARGIN + (x - xMin) * CELL;
  const top = (y: number) => MARGIN + (yMax - y) * CELL;
  // The axes cross at 0, or run along the nearest edge when 0 isn't on the grid.
  const axisX = left(clamp(0, xMin, xMax));
  const axisY = top(clamp(0, yMin, yMax));

  function handleClick(event: MouseEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (!onPick || box.width === 0 || box.height === 0) return;
    const x = ((event.clientX - box.left) / box.width) * width;
    const y = ((event.clientY - box.top) / box.height) * height;
    setCursor(null);
    onPick({
      x: clamp(xMin + Math.round((x - MARGIN) / CELL), xMin, xMax),
      y: clamp(yMax - Math.round((y - MARGIN) / CELL), yMin, yMax),
    });
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (!onPick) return;
    const at = cursor ?? { x: clamp(0, xMin, xMax), y: clamp(0, yMin, yMax) };
    const arrow = ARROWS[event.key];
    if (arrow) {
      event.preventDefault();
      setCursor({
        x: clamp(at.x + arrow[0], xMin, xMax),
        y: clamp(at.y + arrow[1], yMin, yMax),
      });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setCursor(at);
      onPick(at);
    }
  }

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        // At least 28px a square, so a point can be tapped on a phone.
        style={{ width: (width / CELL) * 34, minWidth: (width / CELL) * 28, maxWidth: "100%" }}
        role={onPick ? "application" : "img"}
        aria-label={label}
        tabIndex={onPick ? 0 : undefined}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onBlur={() => setCursor(null)}
        className={`block rounded-control border border-slate-200 bg-white ${
          onPick ? "cursor-pointer focus-visible:ring-4 focus-visible:ring-brand-400" : ""
        }`}
      >
        <g className="stroke-slate-200" strokeWidth={0.4}>
          {range(xMin, xMax).map((x) => (
            <line key={`x${x}`} x1={left(x)} x2={left(x)} y1={top(yMax)} y2={top(yMin)} />
          ))}
          {range(yMin, yMax).map((y) => (
            <line key={`y${y}`} y1={top(y)} y2={top(y)} x1={left(xMin)} x2={left(xMax)} />
          ))}
        </g>
        <g className="stroke-slate-700" strokeWidth={0.7}>
          <line x1={axisX} x2={axisX} y1={top(yMax) - 3} y2={top(yMin)} />
          <line x1={left(xMin)} x2={left(xMax) + 3} y1={axisY} y2={axisY} />
        </g>
        <g className="fill-slate-700" fontSize={3.6} aria-hidden="true">
          {range(xMin, xMax)
            .filter((x) => x !== 0)
            .map((x) => (
              <text key={`x${x}`} x={left(x)} y={axisY + 4.4} textAnchor="middle">
                {String(x).replace("-", "\u2212")}
              </text>
            ))}
          {range(yMin, yMax)
            .filter((y) => y !== 0)
            .map((y) => (
              <text key={`y${y}`} x={axisX - 1.4} y={top(y) + 1.2} textAnchor="end">
                {String(y).replace("-", "\u2212")}
              </text>
            ))}
          <text x={axisX - 1.4} y={axisY + 4.4} textAnchor="end">
            {xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0 ? "0" : ""}
          </text>
          <text x={left(xMax) + 4} y={axisY - 1.5} fontStyle="italic">
            x
          </text>
          <text x={axisX + 1.5} y={top(yMax) - 3.5} fontStyle="italic">
            y
          </text>
        </g>
        {join && marks.length > 1 && (
          <polygon
            points={aroundCentre(marks)
              .map((mark) => `${left(mark.x)},${top(mark.y)}`)
              .join(" ")}
            className="fill-brand-500 stroke-brand-600"
            fillOpacity={0.15}
            strokeWidth={0.7}
          />
        )}
        {marks.map((mark) => (
          <circle
            key={`${pointText(mark)}-${mark.tone}`}
            cx={left(mark.x)}
            cy={top(mark.y)}
            r={2}
            strokeWidth={0.8}
            className={TONES[mark.tone ?? "plain"]}
          />
        ))}
        {cursor && (
          <circle
            cx={left(cursor.x)}
            cy={top(cursor.y)}
            r={3.4}
            fill="none"
            strokeWidth={0.8}
            className="stroke-brand-600"
          />
        )}
      </svg>
      <span className="sr-only" aria-live="polite">
        {cursor ? pointLabel(cursor) : ""}
      </span>
    </div>
  );
}
