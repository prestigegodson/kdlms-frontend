import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "@/api/auth";
import { ApiError } from "@/api/client";
import type { MyMockAttempt } from "@/api/mockExams";
import * as api from "@/api/publicMockExams";
import type { Page } from "@/api/types";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { MockExamDirectoryPage } from "./MockExamDirectoryPage";
import { PublicMockExamPage } from "./PublicMockExamPage";

vi.mock("@/api/auth");
vi.mock("@/api/publicMockExams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/publicMockExams")>()),
  listPublicExams: vi.fn(),
  searchPublicMocks: vi.fn(),
  getPublicMock: vi.fn(),
  startGuestMock: vi.fn(),
  getGuestMockAttempt: vi.fn(),
  saveGuestMockAnswers: vi.fn(),
  submitGuestMock: vi.fn(),
  getGuestMockResult: vi.fn(),
}));

const FREE: api.PublicMockDetail = {
  id: "m1",
  title: "Physics taster",
  examId: "e1",
  examName: "JAMB",
  subjectName: "Physics",
  instructions: "Answer all questions.",
  durationMinutes: 30,
  questionCount: 1,
  free: true,
};
const PAID: api.PublicMockDetail = { ...FREE, id: "m2", title: "Physics mock", free: false };

const ATTEMPT: MyMockAttempt = {
  id: "a1",
  mockExamId: "m1",
  title: "Physics taster",
  submitted: false,
  paper: {
    deadlineAt: "2099-01-10T11:00:00Z",
    serverTime: "2099-01-10T10:30:00Z",
    questions: [
      {
        id: "q1",
        position: 1,
        questionType: "FILL_IN_THE_GAP",
        prompt: "<p>What is g?</p>",
        points: 1,
        options: [],
      },
    ],
    answers: {},
    stimuli: [],
  },
};
const SUBMITTED: MyMockAttempt = { ...ATTEMPT, submitted: true, paper: undefined };
const RESULT: api.GuestMockResult = {
  autoSubmitted: false,
  score: 1,
  totalPoints: 4,
  topics: [
    { topicId: "t1", name: "Mechanics", correct: 1, total: 4, percent: 25, struggling: true },
  ],
};

const TOKEN_KEY = "kdlms.guestMock.m1";

function pageOf(content: api.PublicMock[]): Page<api.PublicMock> {
  return { content, totalElements: content.length, totalPages: 1, number: 0, size: 12 };
}

function Destination() {
  const { pathname, state } = useLocation();
  return (
    <div>
      {pathname} from {(state as { from?: { pathname: string } } | null)?.from?.pathname ?? "-"}
    </div>
  );
}

function renderAt(url: string) {
  const router = createMemoryRouter(
    [
      { path: "/mock-exams", element: <MockExamDirectoryPage /> },
      { path: "/mock-exams/signup", element: <Destination /> },
      { path: "/mock-exams/m1", element: <PublicMockExamPage mockId="m1" /> },
      { path: "/mock-exams/m2", element: <PublicMockExamPage mockId="m2" /> },
      { path: "*", element: <Destination /> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

function signInAsLearner() {
  useAuthStore.setState({
    user: { id: "l1", firstName: "Olu", lastName: "Ade", role: "LEARNER" } as never,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetAuthStore();
  useAuthStore.setState({ hydrated: true });
  vi.mocked(authApi.getAuthConfig).mockResolvedValue({
    googleClientId: null,
    captchaSiteKey: null,
  } as never);
  vi.mocked(api.searchPublicMocks).mockResolvedValue(pageOf([FREE, PAID]));
  vi.mocked(api.listPublicExams).mockResolvedValue([
    {
      id: "e1",
      name: "JAMB",
      subjects: [
        { id: "s1", name: "Physics" },
        { id: "s2", name: "Biology" },
      ],
    },
    { id: "e2", name: "WAEC", subjects: [{ id: "s2", name: "Biology" }] },
  ]);
});

/** Logos have an empty alt, so no role finds them. */
function logos() {
  return [...document.querySelectorAll("img")]
    .map((image) => image.getAttribute("src") ?? "")
    .filter((src) => src.includes("/logo?"));
}

it("shows the logo of an exam that has one", async () => {
  const logo = { examLogoFileId: "f1" };
  vi.mocked(api.searchPublicMocks).mockResolvedValue(pageOf([{ ...FREE, ...logo }, PAID]));
  const router = renderAt("/mock-exams");
  await screen.findByText("Physics mock");
  expect(logos()).toEqual([api.examLogoUrl("e1", "f1")]);

  vi.mocked(api.getPublicMock).mockResolvedValue({ ...FREE, ...logo });
  await router.navigate("/mock-exams/m1");
  await screen.findByText("Answer all questions.");
  expect(logos()).toEqual([api.examLogoUrl("e1", "f1")]);
});

async function choose(label: string, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("MockExamDirectoryPage", () => {
  it("lists every mock to a visitor and marks the free ones", async () => {
    renderAt("/mock-exams");
    expect(await screen.findByText("2 mock exams")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Physics taster/ })).toHaveTextContent("Free");
    const paid = screen.getByRole("link", { name: /Physics mock/ });
    expect(paid).not.toHaveTextContent("Free");
    expect(paid).toHaveAttribute("href", "/mock-exams/m2");
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("sends a learner to the mock in their portal", async () => {
    signInAsLearner();
    renderAt("/mock-exams");
    expect(await screen.findByRole("link", { name: /Physics mock/ })).toHaveAttribute(
      "href",
      "/learner/mock-exams/m2",
    );
    expect(screen.queryByRole("link", { name: "Create an account" })).not.toBeInTheDocument();
  });

  it("keeps the filters in the URL and drops a subject the new exam doesn't have", async () => {
    const router = renderAt("/mock-exams?page=2");
    await screen.findByText("2 mock exams");
    await choose("Subject", "Physics");
    await userEvent.click(screen.getByRole("switch", { name: "Free only" }));
    expect(router.state.location.search).toBe("?subjectId=s1&free=true");
    await choose("Exam", "WAEC");
    expect(router.state.location.search).toBe("?free=true&examId=e2");
    await waitFor(() =>
      expect(api.searchPublicMocks).toHaveBeenLastCalledWith({ examId: "e2", free: true }, 0),
    );
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(router.state.location.search).toBe("");
  });

  it("offers to remove a filter that finds nothing, and to retry a failure", async () => {
    vi.mocked(api.searchPublicMocks).mockResolvedValueOnce(pageOf([]));
    const router = renderAt("/mock-exams?free=true");
    vi.mocked(api.searchPublicMocks).mockRejectedValueOnce(new Error("offline"));
    await userEvent.click(await screen.findByRole("button", { name: "Remove Free only" }));
    expect(router.state.location.search).toBe("");
    expect(await screen.findByText("We couldn't load the mock exams.")).toBeInTheDocument();
  });
});

describe("PublicMockExamPage", () => {
  it("takes a free mock without an account and shows only the score by topic", async () => {
    vi.mocked(api.getPublicMock).mockResolvedValue(FREE);
    vi.mocked(api.startGuestMock)
      .mockRejectedValueOnce(new ApiError(422, "This mock exam isn't available right now."))
      .mockResolvedValue({ token: "tok" });
    vi.mocked(api.getGuestMockAttempt).mockResolvedValueOnce(ATTEMPT).mockResolvedValue(SUBMITTED);
    vi.mocked(api.submitGuestMock).mockResolvedValue(undefined);
    vi.mocked(api.getGuestMockResult).mockResolvedValue(RESULT);
    renderAt("/mock-exams/m1");

    const start = await screen.findByRole("button", { name: "Start free test" });
    await userEvent.click(start);
    expect(await screen.findByText(/isn't available right now/)).toBeInTheDocument();
    await userEvent.click(start);
    expect(await screen.findByText("What is g?")).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBe("tok");

    await userEvent.type(screen.getByRole("textbox"), "9.8");
    await userEvent.click(screen.getAllByRole("button", { name: /Submit/ })[0]);
    await userEvent.click((await screen.findAllByRole("button", { name: /Submit/ })).at(-1)!);
    expect(await screen.findByText("Your score")).toBeInTheDocument();
    expect(api.submitGuestMock).toHaveBeenCalledWith("tok", [
      expect.objectContaining({ questionId: "q1", textAnswer: "9.8" }),
    ]);
    expect(screen.getByText("Mechanics")).toBeInTheDocument();
    expect(screen.getByText("Want to see the answers?")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Take it again" }));
    expect(await screen.findByRole("button", { name: "Start free test" })).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it("resumes in the same browser, and starts afresh once the attempt is gone", async () => {
    localStorage.setItem(TOKEN_KEY, "tok");
    vi.mocked(api.getGuestMockAttempt).mockResolvedValueOnce(ATTEMPT);
    renderAt("/mock-exams/m1");
    expect(await screen.findByText("What is g?")).toBeInTheDocument();
    expect(api.getPublicMock).not.toHaveBeenCalled();

    vi.mocked(api.getGuestMockAttempt).mockRejectedValue(new ApiError(404, "Attempt not found."));
    vi.mocked(api.getPublicMock).mockResolvedValue(FREE);
    renderAt("/mock-exams/m1");
    expect(await screen.findByRole("button", { name: "Start free test" })).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it("asks for an account when the mock isn't free, and remembers the mock", async () => {
    vi.mocked(api.getPublicMock).mockResolvedValue(PAID);
    renderAt("/mock-exams/m2");
    expect(await screen.findByText(/a package that includes JAMB/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start free test" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Create an account" }));
    expect(screen.getByText("/mock-exams/signup from /learner/mock-exams/m2")).toBeInTheDocument();
  });

  it("sends a learner to their portal", () => {
    signInAsLearner();
    renderAt("/mock-exams/m1");
    expect(screen.getByText(/^\/learner\/mock-exams\/m1/)).toBeInTheDocument();
    expect(api.getPublicMock).not.toHaveBeenCalled();
  });
});
