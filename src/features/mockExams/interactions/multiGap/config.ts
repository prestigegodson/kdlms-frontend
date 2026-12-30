import type { ScoreResult, ScoringMode } from "@/features/takeHomeQuizzes/interactions/types";
import { correctGaps, type PartsResponse, scoreParts } from "../shared/parts";

/** Mirrors backend `GapText`. `[[1]]` in the text is where the gap numbered 1 goes. */
export interface MultiGapConfig {
  /** Sanitized HTML. */
  text: string;
  gaps: { id: string; number: number; acceptedAnswers: string[] }[];
}

export interface MultiGapPlayerConfig {
  text: string;
  gaps: { id: string; number: number }[];
}

const GAP = /\[\[([0-9]{1,2})]]/;

/** The text cut at its gaps: plain text, and a number for each gap. */
export function splitAtGaps(text: string): (string | number)[] {
  return text.split(GAP).map((piece, index) => (index % 2 === 1 ? Number(piece) : piece));
}

/** The distinct gap numbers in the HTML, in order. One split by formatting isn't a gap. */
export function gapNumbers(html: string): number[] {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const numbers = new Set<number>();
  while (walker.nextNode()) {
    for (const piece of splitAtGaps(walker.currentNode.textContent ?? "")) {
      if (typeof piece === "number") numbers.add(piece);
    }
  }
  return [...numbers].sort((a, b) => a - b);
}

export function blankMultiGap(): MultiGapConfig {
  return { text: "", gaps: [] };
}

export function toMultiGapPlayer({ text, gaps }: MultiGapConfig): MultiGapPlayerConfig {
  return { text, gaps: gaps.map(({ id, number }) => ({ id, number })) };
}

export function scoreMultiGap(
  config: MultiGapConfig,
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
