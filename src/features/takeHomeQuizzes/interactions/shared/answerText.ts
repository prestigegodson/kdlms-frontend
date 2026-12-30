/** The TS twin of backend `AnswerMatchPolicy#normalize`. */
export function normalizeAnswer(value: string): string {
  return value.trim().replace(/\s+/g, " ").normalize("NFKC").toUpperCase();
}
