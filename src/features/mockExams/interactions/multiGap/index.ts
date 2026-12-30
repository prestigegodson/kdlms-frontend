import { TextCursorInput } from "lucide-react";
import { lazy } from "react";
import { QUESTION_TYPE_LABELS } from "@/features/takeHomeQuizzes/editableQuestion";
import type { InteractionPlugin } from "@/features/takeHomeQuizzes/interactions/types";
import type { PartsResponse } from "../shared/parts";
import {
  blankMultiGap,
  type MultiGapConfig,
  type MultiGapPlayerConfig,
  scoreMultiGap,
  toMultiGapPlayer,
} from "./config";
import { MultiGapPlayer } from "./Player";
import { MultiGapReview } from "./Review";

export const multiGapPlugin: InteractionPlugin<
  MultiGapConfig,
  MultiGapPlayerConfig,
  PartsResponse
> = {
  type: "MULTI_GAP",
  label: QUESTION_TYPE_LABELS.MULTI_GAP,
  icon: TextCursorInput,
  blank: blankMultiGap,
  toPlayerView: toMultiGapPlayer,
  Author: lazy(() => import("./Author").then((module) => ({ default: module.MultiGapAuthor }))),
  Player: MultiGapPlayer,
  Review: MultiGapReview,
  score: scoreMultiGap,
};
