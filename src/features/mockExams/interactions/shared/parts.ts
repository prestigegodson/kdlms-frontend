import { normalizeAnswer } from "@/features/takeHomeQuizzes/interactions/shared/answerText";
import { scoreFromParts } from "@/features/takeHomeQuizzes/interactions/shared/scoring";
import type { ScoreResult, ScoringMode } from "@/features/takeHomeQuizzes/interactions/types";

/** Answers by the id of the part: typed text, an option's id, or a point as "x,y". */
export interface PartsResponse {
  parts: Record<string, string>;
}

/** The response with one part answered, or cleared by an empty `answer`. */
export function withPart(
  response: PartsResponse | null,
  partId: string,
  answer: string,
): PartsResponse {
  const parts = { ...response?.parts };
  if (answer === "") delete parts[partId];
  else parts[partId] = answer;
  return { parts };
}

/** Mirrors backend `AttemptScorer`: every part earns an equal share. */
export function scoreParts(
  partIds: string[],
  correct: ReadonlySet<string>,
  points: number,
  mode: ScoringMode,
): ScoreResult {
  return scoreFromParts(
    points,
    mode,
    partIds.map((partId) => ({
      partId,
      correct: correct.has(partId),
      expectedRef: null,
      givenRef: null,
    })),
  );
}

const NUMBER = /^[+-]?(([0-9]{1,3}(,[0-9]{3})+|[0-9]+)([.][0-9]+)?|[.][0-9]+)$/;

/** The number in one agreed form, or null when the text isn't a plain number. Kept as text, so no digit is lost. */
function canonicalNumber(answer: string): string | null {
  // U+2212 is the minus sign of printed maths.
  const text = normalizeAnswer(answer).replace("\u2212", "-");
  if (!NUMBER.test(text)) return null;
  const [whole, fraction = ""] = text.replace(/[+,-]/g, "").split(".");
  const digits = `${whole.replace(/^0+/, "")}.${fraction.replace(/0+$/, "")}`;
  return text.startsWith("-") && digits !== "." ? `-${digits}` : digits;
}

/** The TS twin of backend `AnswerMatchPolicy#matchesTextOrNumber`, over every accepted answer. */
export function acceptsAnswer(accepted: string[], answer: string | undefined): boolean {
  if (!answer || answer.trim() === "") return false;
  const number = canonicalNumber(answer);
  return accepted.some(
    (expected) =>
      expected.trim() !== "" &&
      (normalizeAnswer(expected) === normalizeAnswer(answer) ||
        (number !== null && canonicalNumber(expected) === number)),
  );
}

/** The gaps, each with its accepted answers, that `response` gets right. */
export function correctGaps(
  gaps: { id: string; acceptedAnswers: string[] }[],
  response: PartsResponse | null,
): Set<string> {
  return new Set(
    gaps
      .filter((gap) => acceptsAnswer(gap.acceptedAnswers, response?.parts[gap.id]))
      .map((gap) => gap.id),
  );
}
