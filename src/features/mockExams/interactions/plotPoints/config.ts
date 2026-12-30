import type { ScoreResult, ScoringMode } from "@/features/takeHomeQuizzes/interactions/types";
import { type PartsResponse, scoreParts } from "../shared/parts";

export interface GridPoint {
  x: number;
  y: number;
}

export interface GridAxes {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** Mirrors backend `PointGrid`. */
export interface PlotPointsConfig extends GridAxes {
  joinPoints: boolean;
  points: (GridPoint & { id: string })[];
}

/** Any slot may hold any point. */
export interface PlotPointsPlayerConfig extends GridAxes {
  joinPoints: boolean;
  slotIds: string[];
}

export const MAX_PLOT_POINTS = 10;
export const AXIS_LIMIT = 20;

export function pointText({ x, y }: GridPoint): string {
  return `${x},${y}`;
}

/** As it is written in maths. */
export function pointLabel({ x, y }: GridPoint): string {
  return `(${x}, ${y})`.replace(/-/g, "\u2212");
}

/** The plotted points by slot; anything that isn't a point is left out. */
export function plottedPoints(
  slotIds: string[],
  response: PartsResponse | null,
): (GridPoint & { id: string })[] {
  return slotIds.flatMap((id) => {
    const match = /^(-?[0-9]+),(-?[0-9]+)$/.exec(response?.parts[id] ?? "");
    return match ? [{ id, x: Number(match[1]), y: Number(match[2]) }] : [];
  });
}

/** Ordered around their centre, so joining them in turn draws a convex shape without crossing lines. */
export function aroundCentre<P extends GridPoint>(points: P[]): P[] {
  const cx = points.reduce((sum, { x }) => sum + x, 0) / points.length;
  const cy = points.reduce((sum, { y }) => sum + y, 0) / points.length;
  return [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );
}

export function blankPlotPoints(): PlotPointsConfig {
  return { xMin: -5, xMax: 5, yMin: -5, yMax: 5, joinPoints: false, points: [] };
}

export function toPlotPointsPlayer({
  xMin,
  xMax,
  yMin,
  yMax,
  joinPoints,
  points,
}: PlotPointsConfig): PlotPointsPlayerConfig {
  return { xMin, xMax, yMin, yMax, joinPoints, slotIds: points.map(({ id }) => id) };
}

export function scorePlotPoints(
  config: PlotPointsConfig,
  response: PartsResponse | null,
  points: number,
  mode: ScoringMode,
): ScoreResult {
  const slotIds = config.points.map(({ id }) => id);
  const plotted = new Set(plottedPoints(slotIds, response).map(pointText));
  const correct = config.points.filter((point) => plotted.has(pointText(point)));
  return scoreParts(slotIds, new Set(correct.map(({ id }) => id)), points, mode);
}
