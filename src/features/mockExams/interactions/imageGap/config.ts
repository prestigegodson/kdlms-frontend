import type { ScoreResult, ScoringMode } from "@/features/takeHomeQuizzes/interactions/types";
import { correctGaps, type PartsResponse, scoreParts } from "../shared/parts";

/** From the top left, as fractions of the picture's width and height. */
export interface GapBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Mirrors backend `ImageGaps`. */
export interface ImageGapConfig {
  /** Null until the author adds one. */
  imageFileId: string | null;
  /** Its width over its height. */
  imageAspect: number;
  gaps: { id: string; box: GapBox; acceptedAnswers: string[] }[];
}

export interface ImageGapPlayerConfig {
  imageFileId: string | null;
  imageAspect: number;
  gaps: { id: string; box: GapBox }[];
}

export const MAX_IMAGE_GAPS = 20;

export function blankImageGap(): ImageGapConfig {
  return { imageFileId: null, imageAspect: 1, gaps: [] };
}

export function toImageGapPlayer({
  imageFileId,
  imageAspect,
  gaps,
}: ImageGapConfig): ImageGapPlayerConfig {
  return { imageFileId, imageAspect, gaps: gaps.map(({ id, box }) => ({ id, box })) };
}

export function scoreImageGap(
  config: ImageGapConfig,
  response: PartsResponse | null,
  points: number,
  mode: ScoringMode,
): ScoreResult {
  return scoreParts(
    config.gaps.map((gap) => gap.id),
    correctGaps(config.gaps, response),
    points,
    mode,
  );
}
