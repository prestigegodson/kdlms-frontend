import { ImagePlus } from "lucide-react";
import { lazy } from "react";
import { QUESTION_TYPE_LABELS } from "@/features/takeHomeQuizzes/editableQuestion";
import type { InteractionPlugin } from "@/features/takeHomeQuizzes/interactions/types";
import type { PartsResponse } from "../shared/parts";
import {
  blankImageGap,
  type ImageGapConfig,
  type ImageGapPlayerConfig,
  scoreImageGap,
  toImageGapPlayer,
} from "./config";
import { ImageGapPlayer } from "./Player";
import { ImageGapReview } from "./Review";

export const imageGapPlugin: InteractionPlugin<
  ImageGapConfig,
  ImageGapPlayerConfig,
  PartsResponse
> = {
  type: "IMAGE_GAP",
  label: QUESTION_TYPE_LABELS.IMAGE_GAP,
  icon: ImagePlus,
  blank: blankImageGap,
  toPlayerView: toImageGapPlayer,
  Author: lazy(() => import("./Author").then((module) => ({ default: module.ImageGapAuthor }))),
  Player: ImageGapPlayer,
  Review: ImageGapReview,
  score: scoreImageGap,
};
