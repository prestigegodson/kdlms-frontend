import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/api/mockExams";
import { QuestionPoolPage } from "./QuestionPoolPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

vi.mock("@/api/mockExams");

const PHYSICS = { id: "s1", name: "Physics" };
const CHEMISTRY = { id: "s2", name: "Chemistry" };

function page<T>(content: T[], totalPages = 1, number = 0) {
  return { content, totalElements: content.length, totalPages, number, size: 20 };
}

const QUESTION: api.MockQuestionSummary = {
  id: "q1",
  type: "SINGLE_CHOICE",
  text: "Unit of force?",
  points: 2,
  topicName: "Mechanics",
  hasPassage: true,
  status: "ACTIVE",
};

function renderAt(search = "") {
  const router = createMemoryRouter(
    [
      { path: "/admin/mock-exams", element: <QuestionPoolPage /> },
      { path: "*", element: null },
    ],
    { initialEntries: [`/admin/mock-exams${search}`] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

async function choose(name: string, action: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
}

describe("QuestionPoolPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listExams).mockResolvedValue([
      { id: "e1", name: "JAMB", subjects: [CHEMISTRY, PHYSICS], subjectsSet: true },
      { id: "e2", name: "WAEC", subjects: [PHYSICS], subjectsSet: true },
    ]);
    vi.mocked(api.listTopics).mockResolvedValue({
      examId: "e1",
      examName: "JAMB",
      subjectId: "s1",
      subjectName: "Physics",
      topics: [{ id: "t1", name: "Mechanics", status: "ACTIVE" }],
    });
    vi.mocked(api.listQuestions).mockResolvedValue(page([QUESTION]));
    vi.mocked(api.listPassages).mockResolvedValue(
      page([{ id: "p1", title: "Bees", questionCount: 3 }]),
    );
  });

  it("lists nothing until an exam and a subject are chosen, and keeps the choice in the URL", async () => {
    const router = renderAt();
    expect(await screen.findByText("Choose an exam and a subject")).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toBeDisabled();

    await userEvent.selectOptions(screen.getByLabelText("Exam"), "JAMB");
    await userEvent.selectOptions(screen.getByLabelText("Subject"), "Physics");
    expect(await screen.findByText("Unit of force?")).toBeInTheDocument();
    expect(router.state.location.search).toBe("?exam=e1&subject=s1");

    // WAEC covers Physics too, so it stays chosen; it doesn't cover Chemistry.
    await userEvent.selectOptions(screen.getByLabelText("Exam"), "WAEC");
    expect(router.state.location.search).toBe("?exam=e2&subject=s1");
    await userEvent.selectOptions(screen.getByLabelText("Exam"), "JAMB");
    await userEvent.selectOptions(screen.getByLabelText("Subject"), "Chemistry");
    await userEvent.selectOptions(screen.getByLabelText("Exam"), "WAEC");
    expect(router.state.location.search).toBe("?exam=e2");
  });

  it("filters on the server and returns to the first page", async () => {
    vi.mocked(api.listQuestions).mockResolvedValue(page([QUESTION], 3));
    renderAt("?exam=e1&subject=s1");
    await userEvent.click(await screen.findByRole("button", { name: "Next page" }));
    await waitFor(() => expect(api.listQuestions).toHaveBeenLastCalledWith(expect.anything(), 1));

    await userEvent.selectOptions(screen.getByLabelText("Topic"), "Mechanics");
    await userEvent.selectOptions(screen.getByLabelText("Type"), "Fill in the gap");
    await userEvent.selectOptions(screen.getByLabelText("Status"), "Retired");
    await userEvent.type(screen.getByLabelText("Search"), "force");
    await waitFor(() =>
      expect(api.listQuestions).toHaveBeenLastCalledWith(
        {
          examId: "e1",
          subjectId: "s1",
          topicId: "t1",
          type: "FILL_IN_THE_GAP",
          status: "RETIRED",
          text: "force",
        },
        0,
      ),
    );
  });

  it("retires a question only after confirming", async () => {
    renderAt("?exam=e1&subject=s1");
    await choose("Unit of force?", "Retire");
    expect(api.retireQuestion).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Retire" }));
    expect(api.retireQuestion).toHaveBeenCalledWith("q1");
    await waitFor(() => expect(api.listQuestions).toHaveBeenCalledTimes(2));
  });

  it("reactivates a retired question, showing a failure", async () => {
    vi.mocked(api.listQuestions).mockResolvedValue(page([{ ...QUESTION, status: "RETIRED" }]));
    vi.mocked(api.reactivateQuestion).mockRejectedValueOnce({});
    renderAt("?exam=e1&subject=s1");
    await choose("Unit of force?", "Reactivate");
    expect(await screen.findByText("That action failed")).toBeInTheDocument();
  });

  it("opens the editors for the chosen exam and subject", async () => {
    const router = renderAt("?exam=e1&subject=s1");
    await userEvent.click(await screen.findByRole("button", { name: "Add question" }));
    expect(router.state.location.pathname).toBe("/admin/mock-exams/questions/new");
    expect(router.state.location.search).toBe("?exam=e1&subject=s1");
  });

  it("opens a copy of a question in the editor", async () => {
    const router = renderAt("?exam=e1&subject=s1");
    await choose("Unit of force?", "Duplicate");
    expect(router.state.location.pathname).toBe("/admin/mock-exams/questions/new");
    expect(router.state.location.search).toBe("?from=q1");
  });

  it("previews a question as a learner answers and reviews it", async () => {
    vi.mocked(api.getQuestion).mockResolvedValue({
      id: "q1",
      examId: "e1",
      subjectId: "s1",
      type: "SINGLE_CHOICE",
      prompt: "<p>Pick the unit</p>",
      points: 2,
      options: [
        { id: "o1", label: "<p>Newton</p>", correct: true },
        { id: "o2", label: "<p>Joule</p>", correct: false },
      ],
      acceptedAnswers: [],
      explanation: "<p>Named after Isaac Newton</p>",
      explanationVideoFileId: "v1",
      status: "ACTIVE",
    });
    renderAt("?exam=e1&subject=s1");
    await choose("Unit of force?", "Preview");
    await userEvent.click(await screen.findByText("Newton"));
    expect(screen.queryByText("Named after Isaac Newton")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    const confirm = await screen.findByRole("dialog", { name: "Submit mock exam?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Submit mock exam" }));
    expect(await screen.findByText(/would score 2 of 2 points/)).toBeInTheDocument();
    expect(screen.getByText("Named after Isaac Newton")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Watch explanation" })).toBeInTheDocument();
  });

  it("adds a question to a passage and deletes a passage after confirming", async () => {
    vi.mocked(api.deletePassage).mockRejectedValueOnce({});
    const router = renderAt("?exam=e1&subject=s1&tab=passages");
    expect(await screen.findByText("Bees")).toBeInTheDocument();
    await choose("Bees", "Delete");
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(api.deletePassage).toHaveBeenCalledWith("p1");
    expect(await screen.findByText("That action failed")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await choose("Bees", "Add question");
    expect(router.state.location.search).toBe("?exam=e1&subject=s1&passage=p1");
  });

  it("publishes a mock, showing why it can't, and unpublishes one after confirming", async () => {
    const mock = {
      id: "m1",
      title: "Mock 1",
      durationMinutes: 60,
      questionCount: 40,
      free: false,
      status: "DRAFT" as api.MockExamStatus,
    };
    vi.mocked(api.listMocks).mockResolvedValue(page([mock]));
    vi.mocked(api.publishMock).mockRejectedValueOnce({}).mockResolvedValue(undefined);
    const router = renderAt("?exam=e1&subject=s1");
    await userEvent.click(await screen.findByRole("tab", { name: "Mocks" }));
    expect(router.state.location.search).toBe("?exam=e1&subject=s1&tab=mocks");
    expect(await screen.findByText("Draft")).toBeInTheDocument();
    await choose("Mock 1", "Publish");
    expect(await screen.findByText("Couldn't publish Mock 1.")).toBeInTheDocument();

    vi.mocked(api.listMocks).mockResolvedValue(page([{ ...mock, status: "PUBLISHED" }]));
    await choose("Mock 1", "Publish");
    expect(await screen.findByText("Published")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't publish Mock 1.")).not.toBeInTheDocument();

    await choose("Mock 1", "Unpublish");
    expect(api.unpublishMock).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Unpublish" }));
    expect(api.unpublishMock).toHaveBeenCalledWith("m1");

    await userEvent.click(await screen.findByRole("button", { name: "Add mock exam" }));
    expect(router.state.location.pathname).toBe("/admin/mock-exams/mocks/new");
  });

  it("shows when the exams or questions can't be loaded", async () => {
    vi.mocked(api.listQuestions).mockRejectedValue({});
    renderAt("?exam=e1&subject=s1");
    expect(await screen.findByText("Failed to load the questions")).toBeInTheDocument();
    vi.mocked(api.listExams).mockRejectedValue({});
    renderAt();
    expect(await screen.findByText("Failed to load the exams")).toBeInTheDocument();
  });
});
