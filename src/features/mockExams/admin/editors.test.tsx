import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/api/mockExams";
import { PassageEditorPage } from "./PassageEditorPage";
import { QuestionEditorPage } from "./QuestionEditorPage";

vi.mock("@/api/mockExams");

// jsdom has no layout, which ProseMirror's caret handling asks for - see RichTextField.test.tsx.
beforeAll(() => {
  document.elementFromPoint = () => null;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});

const SAVED: api.MockQuestion = {
  id: "q1",
  examId: "e1",
  subjectId: "s1",
  topicId: "t2",
  topicName: "Waves",
  passageId: "p9",
  passageTitle: "An old passage",
  type: "SINGLE_CHOICE",
  prompt: "<p>Unit of force?</p>",
  points: 2,
  options: [
    { id: "o1", label: "<p>Newton</p>", correct: true },
    { id: "o2", label: "<p>Joule</p>", correct: false },
  ],
  acceptedAnswers: [],
  status: "ACTIVE",
};

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: "/admin/mock-exams/questions/new", element: <QuestionEditorPage /> },
      { path: "/admin/mock-exams/questions/:questionId", element: <QuestionEditorPage /> },
      { path: "/admin/mock-exams/passages/new", element: <PassageEditorPage /> },
      { path: "/admin/mock-exams/passages/:passageId", element: <PassageEditorPage /> },
      { path: "*", element: null },
    ],
    { initialEntries: [`/admin/mock-exams/${path}`] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.listExams).mockResolvedValue([
    { id: "e1", name: "JAMB", subjects: [{ id: "s1", name: "Physics" }] },
  ]);
  vi.mocked(api.listTopics).mockResolvedValue({
    subjectId: "s1",
    subjectName: "Physics",
    topics: [
      { id: "t1", name: "Mechanics", status: "ACTIVE" },
      { id: "t2", name: "Waves", status: "RETIRED" },
    ],
  });
  vi.mocked(api.listPassages).mockResolvedValue({
    content: [{ id: "p1", title: "Bees", questionCount: 0 }],
    totalElements: 1,
    totalPages: 1,
    number: 0,
    size: 200,
  });
});

describe("QuestionEditorPage", () => {
  beforeEach(() => {
    vi.mocked(api.getQuestion).mockResolvedValue(SAVED);
  });

  it("creates a fill in the gap question with an optional topic", async () => {
    vi.mocked(api.createQuestion).mockRejectedValueOnce({}).mockResolvedValue(SAVED);
    const router = renderAt("questions/new?exam=e1&subject=s1");
    await userEvent.selectOptions(await screen.findByLabelText("Question type"), "Fill in the gap");
    expect(screen.queryByRole("option", { name: "Waves" })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Topic (optional)"), "Mechanics");
    await userEvent.type(screen.getByLabelText("Expected answer"), "9.8");
    await save();
    expect(await screen.findByText("Couldn't save the question.")).toBeInTheDocument();

    await save();
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/mock-exams"));
    expect(router.state.location.search).toBe("?exam=e1&subject=s1");
    expect(api.createQuestion).toHaveBeenLastCalledWith("e1", "s1", {
      topicId: "t1",
      passageId: null,
      type: "FILL_IN_THE_GAP",
      prompt: "<p></p>",
      points: 1,
      options: [],
      acceptedAnswers: ["9.8"],
    });
  });

  it("edits a question, keeping its option ids, retired topic and older passage", async () => {
    vi.mocked(api.editQuestion).mockResolvedValue(SAVED);
    renderAt("questions/q1");
    expect(await screen.findByLabelText("Topic (optional)")).toHaveDisplayValue("Waves (retired)");
    expect(screen.getByLabelText("Passage (optional)")).toHaveDisplayValue("An old passage");
    await userEvent.click(screen.getByRole("radio", { name: "Option 2 is correct" }));
    await save();
    expect(api.editQuestion).toHaveBeenCalledWith("q1", {
      topicId: "t2",
      passageId: "p9",
      type: "SINGLE_CHOICE",
      prompt: "<p>Unit of force?</p>",
      points: 2,
      options: [
        { id: "o1", label: "<p>Newton</p>", correct: false },
        { id: "o2", label: "<p>Joule</p>", correct: true },
      ],
      acceptedAnswers: [],
    });
  });

  it("leaves one correct option when multiple choice becomes single choice", async () => {
    vi.mocked(api.getQuestion).mockResolvedValue({
      ...SAVED,
      type: "MULTI_CHOICE",
      options: SAVED.options.map((option) => ({ ...option, correct: true })),
    });
    renderAt("questions/q1");
    await userEvent.selectOptions(await screen.findByLabelText("Question type"), "Single choice");
    expect(screen.getByRole("radio", { name: "Option 1 is correct" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Option 2 is correct" })).not.toBeChecked();
  });

  it("starts with the passage it was opened from", async () => {
    vi.mocked(api.getPassage).mockResolvedValue({
      id: "p7",
      examId: "e1",
      subjectId: "s1",
      title: "Ants",
      body: "<p>Ants</p>",
    });
    renderAt("questions/new?exam=e1&subject=s1&passage=p7");
    expect(await screen.findByLabelText("Passage (optional)")).toHaveDisplayValue("Ants");
  });

  it("needs an exam and a subject it covers", async () => {
    renderAt("questions/new?exam=e1&subject=s2");
    expect(
      await screen.findByText("Choose an exam and a subject it covers first."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });
});

describe("PassageEditorPage", () => {
  it("creates a passage and returns to the passages", async () => {
    const router = renderAt("passages/new?exam=e1&subject=s1");
    await userEvent.type(await screen.findByLabelText("Title"), "Bees");
    await save();
    expect(api.createPassage).toHaveBeenCalledWith("e1", "s1", "Bees", "<p></p>");
    await waitFor(() =>
      expect(router.state.location.search).toBe("?exam=e1&subject=s1&tab=passages"),
    );
  });

  it("edits a passage, showing a failure", async () => {
    vi.mocked(api.getPassage).mockResolvedValue({
      id: "p1",
      examId: "e1",
      subjectId: "s1",
      title: "Bees",
      body: "<p>Buzz</p>",
    });
    vi.mocked(api.editPassage).mockRejectedValue({});
    renderAt("passages/p1");
    await userEvent.type(await screen.findByLabelText("Title"), "!");
    await save();
    expect(api.editPassage).toHaveBeenCalledWith("p1", "Bees!", "<p>Buzz</p>");
    expect(await screen.findByText("Couldn't save the passage.")).toBeInTheDocument();
  });
});
