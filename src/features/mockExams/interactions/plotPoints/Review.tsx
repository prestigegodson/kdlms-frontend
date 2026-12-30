import { useParticipantNoun } from "@/components/ParticipantNoun";
import type { ReviewProps } from "../shared/types";
import { plottedPoints, type PlotPointsConfig, pointLabel, pointText } from "./config";
import { type GridMark, PointGrid } from "./PointGrid";

/** The grid with the plotted points, right or wrong, and those that were missed. */
export function PlotPointsReview({ config, response, perspective }: ReviewProps<PlotPointsConfig>) {
  const { Singular } = useParticipantNoun();
  const expected = new Set(config.points.map(pointText));
  const plotted = plottedPoints(
    config.points.map(({ id }) => id),
    response,
  );
  const given = new Set(plotted.map(pointText));
  const marks: GridMark[] = [
    ...plotted.map((point) => ({
      ...point,
      tone: expected.has(pointText(point)) ? ("correct" as const) : ("wrong" as const),
    })),
    ...config.points
      .filter((point) => !given.has(pointText(point)))
      .map((point) => ({ ...point, tone: "missed" as const })),
  ];
  const right = plotted.filter((point) => expected.has(pointText(point)));
  const wrong = plotted.filter((point) => !expected.has(pointText(point)));

  return (
    <div className="space-y-2 text-sm">
      <PointGrid axes={config} marks={marks} join={false} label="The points plotted" />
      <p>
        <span className="text-slate-500">
          {perspective === "self" ? "Your points" : `${Singular}'s points`}:{" "}
        </span>
        {plotted.length === 0 && <span className="text-slate-500">No answer</span>}
        {right.length > 0 && (
          <span className="text-green-700">{right.map(pointLabel).join(", ")} right</span>
        )}
        {right.length > 0 && wrong.length > 0 && "; "}
        {wrong.length > 0 && (
          <span className="text-red-700">{wrong.map(pointLabel).join(", ")} wrong</span>
        )}
      </p>
      <p>
        <span className="text-slate-500">Correct points: </span>
        {config.points.map(pointLabel).join(", ")}
      </p>
    </div>
  );
}
