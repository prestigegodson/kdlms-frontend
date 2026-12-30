import type { ScoreResult, ScoringMode } from "@/features/takeHomeQuizzes/interactions/types";
import { type PartsResponse, scoreParts } from "../shared/parts";

export interface GroupOption {
  id: string;
  /** Sanitized HTML, as is a group's label. */
  label: string;
}

export interface OptionGroup {
  id: string;
  label: string;
  options: GroupOption[];
  /** Null until the author marks one. */
  correctOptionId: string | null;
}

/** Mirrors backend `OptionGroups`. */
export interface PickFromGroupsConfig {
  groups: OptionGroup[];
}

export interface PickFromGroupsPlayerConfig {
  groups: Omit<OptionGroup, "correctOptionId">[];
}

export const MAX_GROUPS = 10;
export const MAX_GROUP_OPTIONS = 10;

export function blankOption(): GroupOption {
  return { id: crypto.randomUUID(), label: "" };
}

export function blankGroup(): OptionGroup {
  return {
    id: crypto.randomUUID(),
    label: "",
    options: [blankOption(), blankOption()],
    correctOptionId: null,
  };
}

export function blankPickFromGroups(): PickFromGroupsConfig {
  return { groups: [blankGroup(), blankGroup()] };
}

export function toPickFromGroupsPlayer(config: PickFromGroupsConfig): PickFromGroupsPlayerConfig {
  return { groups: config.groups.map(({ id, label, options }) => ({ id, label, options })) };
}

export function scorePickFromGroups(
  config: PickFromGroupsConfig,
  response: PartsResponse | null,
  points: number,
  mode: ScoringMode,
): ScoreResult {
  const correct = config.groups.filter(
    ({ id, correctOptionId }) => correctOptionId && response?.parts[id] === correctOptionId,
  );
  return scoreParts(
    config.groups.map((group) => group.id),
    new Set(correct.map((group) => group.id)),
    points,
    mode,
  );
}
