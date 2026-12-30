import { ListTodo } from "lucide-react";
import { lazy } from "react";
import { QUESTION_TYPE_LABELS } from "@/features/takeHomeQuizzes/editableQuestion";
import type { InteractionPlugin } from "@/features/takeHomeQuizzes/interactions/types";
import type { PartsResponse } from "../shared/parts";
import {
  blankPickFromGroups,
  type PickFromGroupsConfig,
  type PickFromGroupsPlayerConfig,
  scorePickFromGroups,
  toPickFromGroupsPlayer,
} from "./config";
import { PickFromGroupsPlayer } from "./Player";
import { PickFromGroupsReview } from "./Review";

export const pickFromGroupsPlugin: InteractionPlugin<
  PickFromGroupsConfig,
  PickFromGroupsPlayerConfig,
  PartsResponse
> = {
  type: "PICK_FROM_GROUPS",
  label: QUESTION_TYPE_LABELS.PICK_FROM_GROUPS,
  icon: ListTodo,
  blank: blankPickFromGroups,
  toPlayerView: toPickFromGroupsPlayer,
  Author: lazy(() =>
    import("./Author").then((module) => ({ default: module.PickFromGroupsAuthor })),
  ),
  Player: PickFromGroupsPlayer,
  Review: PickFromGroupsReview,
  score: scorePickFromGroups,
};
