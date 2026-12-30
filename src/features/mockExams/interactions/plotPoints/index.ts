import { ChartScatter } from "lucide-react";
import { lazy } from "react";
import { QUESTION_TYPE_LABELS } from "@/features/takeHomeQuizzes/editableQuestion";
import type { InteractionPlugin } from "@/features/takeHomeQuizzes/interactions/types";
import type { PartsResponse } from "../shared/parts";
import {
  blankPlotPoints,
  type PlotPointsConfig,
  type PlotPointsPlayerConfig,
  scorePlotPoints,
  toPlotPointsPlayer,
} from "./config";
import { PlotPointsPlayer } from "./Player";
import { PlotPointsReview } from "./Review";

export const plotPointsPlugin: InteractionPlugin<
  PlotPointsConfig,
  PlotPointsPlayerConfig,
  PartsResponse
> = {
  type: "PLOT_POINTS",
  label: QUESTION_TYPE_LABELS.PLOT_POINTS,
  icon: ChartScatter,
  blank: blankPlotPoints,
  toPlayerView: toPlotPointsPlayer,
  Author: lazy(() => import("./Author").then((module) => ({ default: module.PlotPointsAuthor }))),
  Player: PlotPointsPlayer,
  Review: PlotPointsReview,
  score: scorePlotPoints,
};
