import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as api from "@/api/mockExams";
import { FailedQuestionsPage } from "./FailedQuestionsPage";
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
  listMyFailedQuestions: vi.fn(),
}));

const MOCK: api.MyMockDetail = {
  id: "m1",
  title: "Mock 1",
  examId: "e1",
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
  topics: [
    { topicId: "t1", name: "Mechanics", correct: 1, total: 5, percent: 20, struggling: true },
    { correct: 1, total: 1, percent: 100, struggling: false },
  ],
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
      { path: "/learner/mock-exams/topics/:topicId", element: <FailedQuestionsPage /> },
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
  it("answers a question in parts, counting it as unanswered once emptied", async () => {
    vi.mocked(api.saveMyMockAnswers).mockResolvedValue(CLOCK);
    vi.mocked(api.submitMyMock).mockResolvedValue(undefined);
    vi.mocked(api.getMyMockReview).mockResolvedValue(REVIEW);
    vi.mocked(api.getMyMockAttempt).mockResolvedValue({
      ...ATTEMPT,
      paper: {
        ...ATTEMPT.paper!,
        answers: {},
        questions: [
          {
            ...ATTEMPT.paper!.questions[0],
            questionType: "MULTI_GAP",
            playerConfig: { text: "<p>A has [[1]]</p>", gaps: [{ id: "g1", number: 1 }] },
          },
        ],
      },
    });
    renderAt("/learner/mock-exams/attempts/a1");
    const gap = await screen.findByLabelText("Gap 1");
    await userEvent.type(gap, "4");
    await userEvent.clear(gap);
    await userEvent.click(screen.getByRole("button", { name: /^Submit/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(/1 .*(unanswered|not answered|haven't)/i);
    await userEvent.click(within(dialog).getByRole("button", { name: /Submit/ }));
    await waitFor(() =>
      expect(api.submitMyMock).toHaveBeenCalledWith("a1", [
        {
          questionId: "q1",
          selectedOptionIds: [],
          textAnswer: null,
          interaction: { type: "MULTI_GAP", response: { parts: {} } },
        },
      ]),
    );
  });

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
    expect(screen.getByRole("row", { name: "Mechanics 1 5 20%" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Other 1 1 100%" })).toBeInTheDocument();
    expect(screen.queryByText("Struggling")).not.toBeInTheDocument();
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

describe("FailedQuestionsPage", () => {
  const URL = "/learner/mock-exams/topics/t1?exam=e1&subject=s1";

  it("groups the failed questions by attempt and plays each video from its own", async () => {
    const question = { ...REVIEW.questions[0], textAnswer: "wrong", awardedPoints: 0 };
    vi.mocked(api.getMyMockVideoUrl).mockResolvedValue({
      url: "https://bucket.example/v.mp4",
      expiresAt: CLOCK.deadlineAt,
    });
    vi.mocked(api.listMyFailedQuestions).mockResolvedValue({
      topicName: "Mechanics",
      stimuli: [],
      questions: {
        content: [
          { attemptId: "a2", title: "Mock 2", submittedAt: CLOCK.serverTime, question },
          {
            attemptId: "a1",
            title: "Mock 1",
            submittedAt: CLOCK.serverTime,
            question: { ...question, id: "q7", position: 7 },
          },
        ],
        totalElements: 22,
        totalPages: 2,
        number: 0,
        size: 20,
      },
    });
    renderAt(URL);
    expect(await screen.findByRole("heading", { name: "Mock 2" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mock 1" })).toBeInTheDocument();
    expect(screen.getByText("Question 7")).toBeInTheDocument();
    expect(screen.getAllByText("Because.")).toHaveLength(2);
    expect(api.listMyFailedQuestions).toHaveBeenLastCalledWith("t1", "e1", "s1", 0);

    await userEvent.click(screen.getAllByRole("button", { name: "Watch explanation" })[1]);
    await waitFor(() =>
      expect(api.getMyMockVideoUrl).toHaveBeenCalledWith(api.myMockVideoPath("a1", "q7")),
    );
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() =>
      expect(api.listMyFailedQuestions).toHaveBeenLastCalledWith("t1", "e1", "s1", 1),
    );
  });

  it("offers to try again when loading fails", async () => {
    vi.mocked(api.listMyFailedQuestions).mockRejectedValue(new ApiError(503, "Try again shortly."));
    renderAt(URL);
    expect(await screen.findByText("Try again shortly.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });
});
