import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as api from "@/api/mockExams";
import { MockExamAttemptPage } from "./MockExamAttemptPage";
import { MockExamStartPage } from "./MockExamStartPage";

vi.mock("@/api/mockExams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/mockExams")>()),
  getMyMock: vi.fn(),
  startMyMock: vi.fn(),
  getMyMockAttempt: vi.fn(),
  saveMyMockAnswers: vi.fn(),
  submitMyMock: vi.fn(),
  getMyMockReview: vi.fn(),
  getMyMockVideoUrl: vi.fn(),
}));

const MOCK: api.MyMockDetail = {
  id: "m1",
  title: "Mock 1",
  examName: "JAMB",
  subjectName: "Physics",
  instructions: "Answer all questions.",
  durationMinutes: 60,
  questionCount: 2,
  canStart: true,
};

const CLOCK = { deadlineAt: "2099-01-10T11:00:00Z", serverTime: "2099-01-10T10:30:00Z" };

const ATTEMPT: api.MyMockAttempt = {
  id: "a1",
  mockExamId: "m1",
  title: "Mock 1",
  submitted: false,
  paper: {
    ...CLOCK,
    questions: [1, 2].map((position) => ({
      id: `q${position}`,
      position,
      questionType: "FILL_IN_THE_GAP" as const,
      prompt: `<p>Question ${position}?</p>`,
      points: 1,
      options: [],
    })),
    answers: { q1: { selectedOptionIds: [], textAnswer: "9.8" } },
    stimuli: [],
  },
};

const REVIEW: api.MyMockReview = {
  autoSubmitted: false,
  score: 1,
  totalPoints: 2,
  stimuli: [],
  questions: [
    {
      id: "q1",
      position: 1,
      questionType: "FILL_IN_THE_GAP",
      prompt: "<p>Question 1?</p>",
      points: 1,
      options: [],
      acceptedAnswers: ["9.8"],
      selectedOptionIds: [],
      textAnswer: "9.8",
      awardedPoints: 1,
      correct: true,
      explanation: "<p>Because.</p>",
      hasExplanationVideo: true,
    },
  ],
};

function renderAt(url: string) {
  const router = createMemoryRouter(
    [
      { path: "/learner/mock-exams", element: <div>Mock exams list</div> },
      { path: "/learner/mock-exams/attempts/:attemptId", element: <MockExamAttemptPage /> },
      { path: "/learner/mock-exams/:mockId", element: <MockExamStartPage /> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("MockExamStartPage", () => {
  it("shows the instructions, then starts and opens the attempt", async () => {
    vi.mocked(api.getMyMock).mockResolvedValue(MOCK);
    vi.mocked(api.startMyMock)
      .mockRejectedValueOnce(new ApiError(422, "This mock exam isn't available right now."))
      .mockResolvedValue({ attemptId: "a1" });
    vi.mocked(api.getMyMockAttempt).mockResolvedValue(ATTEMPT);
    const router = renderAt("/learner/mock-exams/m1");
    expect(await screen.findByText("Answer all questions.")).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start mock exam" });
    await userEvent.click(start);
    expect(await screen.findByText(/isn't available right now/)).toBeInTheDocument();
    await userEvent.click(start);
    expect(await screen.findByText("Question 1?")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/learner/mock-exams/attempts/a1");
  });

  it("offers to resume, or points to the packages", async () => {
    vi.mocked(api.getMyMock).mockResolvedValueOnce({ ...MOCK, attemptId: "a1" });
    renderAt("/learner/mock-exams/m1");
    expect(await screen.findByRole("button", { name: "Resume mock exam" })).toBeInTheDocument();

    vi.mocked(api.getMyMock).mockResolvedValue({ ...MOCK, canStart: false });
    const router = renderAt("/learner/mock-exams/m1");
    await userEvent.click(await screen.findByRole("button", { name: "See packages" }));
    expect(router.state.location.search).toBe("?tab=packages");
  });
});

describe("MockExamAttemptPage", () => {
  it("resumes with saved answers, submits with a gap and shows the result", async () => {
    vi.mocked(api.getMyMockAttempt).mockResolvedValue(ATTEMPT);
    vi.mocked(api.submitMyMock).mockResolvedValue();
    vi.mocked(api.getMyMockReview).mockResolvedValue(REVIEW);
    vi.mocked(api.getMyMockVideoUrl).mockResolvedValue({
      url: "https://bucket.example/v.mp4",
      expiresAt: CLOCK.deadlineAt,
    });
    renderAt("/learner/mock-exams/attempts/a1");
    expect(await screen.findByDisplayValue("9.8")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    const dialog = await screen.findByRole("dialog", { name: "Submit mock exam?" });
    expect(within(dialog).getByText(/haven't answered 1 of 2 questions/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Submit mock exam" }));

    expect(await screen.findByText("Because.")).toBeInTheDocument();
    expect(api.submitMyMock).toHaveBeenCalledWith("a1", [
      expect.objectContaining({ questionId: "q1", textAnswer: "9.8" }),
    ]);
    expect(api.getMyMockVideoUrl).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Watch explanation" }));
    await waitFor(() => expect(api.getMyMockVideoUrl).toHaveBeenCalledTimes(1));
  });

  it("saves an edit and keeps the paper on screen", async () => {
    vi.mocked(api.getMyMockAttempt).mockResolvedValue(ATTEMPT);
    vi.mocked(api.saveMyMockAnswers).mockResolvedValue(CLOCK);
    renderAt("/learner/mock-exams/attempts/a1");
    await userEvent.type(await screen.findByDisplayValue("9.8"), "1");
    await userEvent.tab();
    await waitFor(() => expect(api.saveMyMockAnswers).toHaveBeenCalled());
    expect(await screen.findByText("Question 1?")).toBeInTheDocument();
  });

  it("lets the learner try again when submitting fails", async () => {
    vi.mocked(api.getMyMockAttempt).mockResolvedValue(ATTEMPT);
    vi.mocked(api.submitMyMock).mockRejectedValue(new ApiError(503, "Try again shortly."));
    renderAt("/learner/mock-exams/attempts/a1");
    await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Submit mock exam" }));
    expect(await screen.findByText("Try again shortly.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again|retry/i }));
    expect(await screen.findByDisplayValue("9.8")).toBeInTheDocument();
  });

  it("says when the time ran out", async () => {
    vi.mocked(api.getMyMockAttempt).mockResolvedValue({
      ...ATTEMPT,
      submitted: true,
      paper: undefined,
    });
    vi.mocked(api.getMyMockReview).mockResolvedValue({ ...REVIEW, autoSubmitted: true });
    renderAt("/learner/mock-exams/attempts/a1");
    expect(await screen.findByText(/Your time ran out/)).toBeInTheDocument();
  });
});
