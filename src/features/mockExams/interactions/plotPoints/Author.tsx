import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { Select } from "@/components/ui/Select";
import type { AuthorProps } from "../shared/types";
import {
  AXIS_LIMIT,
  type GridAxes,
  type GridPoint,
  MAX_PLOT_POINTS,
  type PlotPointsConfig,
  pointLabel,
  pointText,
} from "./config";
import { PointGrid } from "./PointGrid";

const AXES: { key: keyof GridAxes; label: string }[] = [
  { key: "xMin", label: "x from" },
  { key: "xMax", label: "x to" },
  { key: "yMin", label: "y from" },
  { key: "yMax", label: "y to" },
];

function axisChoices(value: GridAxes, key: keyof GridAxes): number[] {
  const all = Array.from({ length: 2 * AXIS_LIMIT + 1 }, (_, index) => index - AXIS_LIMIT);
  switch (key) {
    case "xMin":
      return all.filter((n) => n < value.xMax);
    case "xMax":
      return all.filter((n) => n > value.xMin);
    case "yMin":
      return all.filter((n) => n < value.yMax);
    case "yMax":
      return all.filter((n) => n > value.yMin);
  }
}

/** The axes, and the correct points placed on the grid itself. */
export function PlotPointsAuthor({
  value,
  onChange,
  disabled,
  idPrefix,
}: AuthorProps<PlotPointsConfig>) {
  function changeAxis(key: keyof GridAxes, end: number) {
    const next = { ...value, [key]: end };
    onChange({
      ...next,
      points: next.points.filter(
        ({ x, y }) => x >= next.xMin && x <= next.xMax && y >= next.yMin && y <= next.yMax,
      ),
    });
  }

  function toggle(point: GridPoint) {
    const others = value.points.filter((other) => pointText(other) !== pointText(point));
    if (others.length < value.points.length) onChange({ ...value, points: others });
    else if (others.length < MAX_PLOT_POINTS) {
      onChange({ ...value, points: [...others, { id: crypto.randomUUID(), ...point }] });
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {AXES.map(({ key, label }) => (
          <FormField key={key} label={label} htmlFor={`${idPrefix}-${key}`}>
            <Select
              id={`${idPrefix}-${key}`}
              value={value[key]}
              onChange={(event) => changeAxis(key, Number(event.target.value))}
              disabled={disabled}
            >
              {axisChoices(value, key).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </FormField>
        ))}
      </div>
      <FormField
        label="Correct points"
        description={`Tap the grid to add a point, and tap it again to remove it. Up to ${MAX_PLOT_POINTS}.`}
      >
        <PointGrid
          axes={value}
          marks={value.points}
          join={value.joinPoints}
          label="Correct points"
          onPick={disabled ? undefined : toggle}
        />
        <p className="mt-2 text-sm text-slate-700" aria-live="polite">
          {value.points.length > 0 ? value.points.map(pointLabel).join(", ") : "No points yet"}
        </p>
      </FormField>
      <label
        htmlFor={`${idPrefix}-join`}
        className="flex items-center gap-2 text-sm text-slate-700"
      >
        <Checkbox
          id={`${idPrefix}-join`}
          checked={value.joinPoints}
          onChange={(event) => onChange({ ...value, joinPoints: event.target.checked })}
          disabled={disabled}
        />
        Join the points into a shape once they are all placed
      </label>
    </div>
  );
}
