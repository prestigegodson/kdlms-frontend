import { withPart } from "../shared/parts";
import type { PlayerProps } from "../shared/types";
import {
  type GridPoint,
  plottedPoints,
  type PlotPointsPlayerConfig,
  pointLabel,
  pointText,
} from "./config";
import { PointGrid } from "./PointGrid";

export function PlotPointsPlayer({
  config,
  value,
  onChange,
  disabled,
}: PlayerProps<PlotPointsPlayerConfig>) {
  const { slotIds } = config;
  const plotted = plottedPoints(slotIds, value);
  const full = plotted.length === slotIds.length;

  function toggle(point: GridPoint) {
    const placed = plotted.find((other) => pointText(other) === pointText(point));
    if (placed) {
      onChange(withPart(value, placed.id, ""));
      return;
    }
    const free = slotIds.find((id) => !plotted.some((other) => other.id === id));
    if (free) onChange(withPart(value, free, pointText(point)));
  }

  return (
    <div className="space-y-2">
      <PointGrid
        axes={config}
        marks={plotted}
        join={config.joinPoints && full}
        label="Grid. Move with the arrow keys and press Enter to place or remove a point."
        onPick={disabled ? undefined : toggle}
      />
      <p className="text-sm text-slate-600" aria-live="polite">
        {plotted.length} of {slotIds.length} {slotIds.length === 1 ? "point" : "points"} placed
        {plotted.length > 0 && `: ${plotted.map(pointLabel).join(", ")}`}.{" "}
        {full ? "Tap a point to remove it." : "Tap the grid to place a point."}
      </p>
    </div>
  );
}
