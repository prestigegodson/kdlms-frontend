import { expect, it } from "vitest";
import { pluginFor } from "@/features/takeHomeQuizzes/interactions/registry";
import type { PartsResponse } from "./shared/parts";

interface Fixture {
  description: string;
  type: string;
  config: object;
  response: PartsResponse | { order: string[] };
  points: string;
  awarded: string;
  correct: string[];
}

/** The backend's PartedContentTest marks the same files, so the sample paper can't mark differently. */
const FIXTURES = import.meta.glob<Fixture>(
  "../../../../../kdlms-backend/src/test/resources/mock-interaction-fixtures/*.json",
  { eager: true, import: "default" },
);

it("finds the shared fixtures", () => {
  expect(new Set(Object.values(FIXTURES).map(({ type }) => type)).size).toBe(5);
});

it.each(Object.values(FIXTURES))("$type: $description", (fixture) => {
  const score = pluginFor(fixture.type)!.score(
    fixture.config,
    fixture.response,
    Number(fixture.points),
    "PARTIAL",
  );
  expect(score.awarded).toBe(Number(fixture.awarded));
  expect(
    score.parts
      .filter((part) => part.correct)
      .map((part) => part.partId)
      .sort(),
  ).toEqual([...fixture.correct].sort());
});
