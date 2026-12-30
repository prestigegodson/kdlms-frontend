import { afterEach, expect, it, vi } from "vitest";
import { setAccessTokenProvider } from "@/api/client";
import { submitMyMock } from "@/api/mockExams";
import { submitGuestMock } from "@/api/publicMockExams";
import type { AnswerCommand } from "@/api/publicTakeHomeQuiz";

const ANSWER: AnswerCommand = {
  questionId: "q1",
  selectedOptionIds: [],
  textAnswer: null,
  interaction: { type: "MULTI_GAP", response: { parts: { g1: "9.8" } } },
};

afterEach(() => {
  setAccessTokenProvider(() => null);
  vi.unstubAllGlobals();
});

it("sends answers given in parts, and a visitor's without the login", async () => {
  const fetchMock = vi
    .fn()
    .mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetchMock);
  setAccessTokenProvider(() => "secret");

  await submitMyMock("a1", [ANSWER]);
  await submitGuestMock("tok", [ANSWER]);

  const [mine, guests] = fetchMock.mock.calls as [string, RequestInit & { headers: Headers }][];
  for (const [, { body }] of [mine, guests]) {
    expect(JSON.parse(body as string).answers[0].interaction).toEqual({
      response: { parts: { g1: "9.8" } },
    });
  }
  expect(guests[0]).toContain("/api/v1/public/mock-exam-attempts/tok/submit");
  expect(mine[1].headers.get("Authorization")).toBe("Bearer secret");
  expect(guests[1].headers.has("Authorization")).toBe(false);
});
