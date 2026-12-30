import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as files from "@/api/files";
import * as api from "@/api/mockExams";
import { PassageEditorPage } from "./PassageEditorPage";
import { QuestionEditorPage } from "./QuestionEditorPage";

vi.mock("@/api/mockExams");
vi.mock("@/api/files", async (importActual) => ({
  ...(await importActual<typeof files>()),
  uploadMediaFile: vi.fn(),
  getFileMediaUrl: vi.fn(),
  deleteFile: vi.fn(),
}));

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
    { id: "e1", name: "JAMB", subjects: [{ id: "s1", name: "Physics" }], subjectsSet: true },
  ]);
  vi.mocked(api.listTopics).mockResolvedValue({
    examId: "e1",
    examName: "JAMB",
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
    await userEvent.type(
      screen.getByLabelText("Accepted answers"),
      "9.8{Enter}nine point eight{Enter}",
    );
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
      acceptedAnswers: ["9.8", "nine point eight"],
      explanation: "<p></p>",
      explanationVideoFileId: null,
    });
  });

  it("creates a question answered in parts", async () => {
    vi.mocked(api.createQuestion).mockResolvedValue(SAVED);
    renderAt("questions/new?exam=e1&subject=s1");
    await userEvent.selectOptions(await screen.findByLabelText("Question type"), "Plot points");
    fireEvent.keyDown(await screen.findByRole("application"), { key: "Enter" });
    expect(screen.queryByText(/shared equally/)).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("application"), { key: "ArrowUp" });
    fireEvent.keyDown(screen.getByRole("application"), { key: "Enter" });
    expect(screen.getByText(/shared equally between the 2 parts/)).toBeInTheDocument();
    await save();
    expect(api.createQuestion).toHaveBeenCalledWith(
      "e1",
      "s1",
      expect.objectContaining({
        type: "PLOT_POINTS",
        options: [],
        acceptedAnswers: [],
        interaction: expect.objectContaining({
          xMin: -5,
          points: [
            expect.objectContaining({ x: 0, y: 0 }),
            expect.objectContaining({ x: 0, y: 1 }),
          ],
        }),
      }),
    );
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
      explanation: "<p></p>",
      explanationVideoFileId: null,
    });
  });

  it("saves a copy as a new question, without the retired topic or the video", async () => {
    vi.mocked(api.getQuestion).mockResolvedValue({
      ...SAVED,
      explanation: "<p>Why</p>",
      explanationVideoFileId: "v1",
    });
    vi.mocked(api.createQuestion).mockResolvedValue(SAVED);
    renderAt("questions/new?from=q1");
    expect(await screen.findByText(/video isn't copied/)).toBeInTheDocument();
    expect(screen.getByLabelText("Topic (optional)")).toHaveDisplayValue("No topic");
    await save();
    expect(api.editQuestion).not.toHaveBeenCalled();
    expect(api.createQuestion).toHaveBeenCalledWith("e1", "s1", {
      topicId: null,
      passageId: "p9",
      type: "SINGLE_CHOICE",
      prompt: "<p>Unit of force?</p>",
      points: 2,
      options: [
        { id: null, label: "<p>Newton</p>", correct: true },
        { id: null, label: "<p>Joule</p>", correct: false },
      ],
      acceptedAnswers: [],
      explanation: "<p>Why</p>",
      explanationVideoFileId: null,
    });
  });

  it("keeps an active topic on a copy", async () => {
    vi.mocked(api.getQuestion).mockResolvedValue({
      ...SAVED,
      topicId: "t1",
      topicName: "Mechanics",
    });
    renderAt("questions/new?from=q1");
    expect(await screen.findByLabelText("Topic (optional)")).toHaveDisplayValue("Mechanics");
  });

  it("previews unsaved changes with the passage, saving nothing", async () => {
    vi.mocked(api.getPassage).mockResolvedValue({
      id: "p1",
      examId: "e1",
      subjectId: "s1",
      title: "Bees",
      body: "<p>Bees make honey</p>",
    });
    renderAt("questions/q1");
    await userEvent.selectOptions(await screen.findByLabelText("Passage (optional)"), "Bees");
    const points = screen.getByLabelText("Points");
    await userEvent.clear(points);
    await userEvent.type(points, "7");
    await userEvent.click(screen.getByRole("button", { name: "Preview" }));
    const preview = await screen.findByRole("dialog", { name: "Preview question" });
    expect((await within(preview).findAllByText("Bees make honey")).length).toBeGreaterThan(0);
    expect(within(preview).getByText(/7 (points|pts)/)).toBeInTheDocument();
    await userEvent.click(within(preview).getByRole("button", { name: "Close preview" }));
    expect(screen.getByLabelText("Points")).toHaveValue(7);
    expect(api.editQuestion).not.toHaveBeenCalled();
  });

  it.each([
    "Fill in the gap",
    "Multiple gaps",
    "Pick from groups",
    "Gaps on a picture",
    "Plot points",
  ])("previews an unfinished %s question", async (type) => {
    renderAt("questions/new?exam=e1&subject=s1");
    await userEvent.selectOptions(await screen.findByLabelText("Question type"), type);
    await userEvent.click(screen.getByRole("button", { name: "Preview" }));
    const preview = await screen.findByRole("dialog", { name: "Preview question" });
    await userEvent.click(await within(preview).findByRole("button", { name: "Submit" }));
    const confirm = await screen.findByRole("dialog", { name: "Submit mock exam?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Submit mock exam" }));
    expect(await within(preview).findByText(/would score 0 of 1 points/)).toBeInTheDocument();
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

describe("answer explanation", () => {
  const mp4 = new File(["video"], "answer.mp4", { type: "video/mp4" });
  const stored = (fileId: string) => ({
    fileId,
    fileName: "answer.mp4",
    contentType: "video/mp4",
    sizeBytes: 5,
  });
  const choose = async (file: File) =>
    userEvent.upload(await screen.findByLabelText("Video file"), file, { applyAccept: false });

  beforeEach(() => {
    vi.mocked(api.getQuestion).mockResolvedValue({
      ...SAVED,
      explanation: "<p>Because</p>",
      explanationVideoFileId: "v1",
    });
    vi.mocked(api.editQuestion).mockResolvedValue(SAVED);
    vi.mocked(files.getFileMediaUrl).mockImplementation(async (fileId) => ({
      url: `https://bucket/${fileId}`,
      expiresAt: "2027-01-01T00:00:00Z",
    }));
    vi.mocked(files.deleteFile).mockResolvedValue(undefined);
  });

  it("replaces a saved video, which only the server deletes", async () => {
    let finish: (file: files.StoredFileView) => void = () => {};
    vi.mocked(files.uploadMediaFile).mockImplementation((_file, options) => {
      options?.onProgress?.(0.4);
      return new Promise((resolve) => (finish = resolve));
    });
    const router = renderAt("questions/q1");
    expect(await screen.findByTitle("Answer explanation")).toHaveAttribute(
      "src",
      "https://bucket/v1",
    );
    await choose(mp4);
    expect(vi.mocked(files.uploadMediaFile).mock.calls[0][1]?.purpose).toBe("MOCK_EXAM_VIDEO");
    expect(await screen.findByText("Uploading 40%")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    finish(stored("v2"));
    await waitFor(() =>
      expect(screen.getByTitle("Answer explanation")).toHaveAttribute("src", "https://bucket/v2"),
    );
    await save();
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/mock-exams"));
    expect(vi.mocked(api.editQuestion).mock.calls[0][1]).toMatchObject({
      explanation: "<p>Because</p>",
      explanationVideoFileId: "v2",
    });
    expect(files.deleteFile).not.toHaveBeenCalled();
  });

  it("removes a saved video", async () => {
    renderAt("questions/q1");
    await userEvent.click(await screen.findByRole("button", { name: "Remove video" }));
    expect(screen.queryByTitle("Answer explanation")).not.toBeInTheDocument();
    await save();
    expect(vi.mocked(api.editQuestion).mock.calls[0][1].explanationVideoFileId).toBeNull();
    expect(files.deleteFile).not.toHaveBeenCalled();
  });

  it("deletes an upload that is replaced or left without saving", async () => {
    vi.mocked(files.uploadMediaFile)
      .mockResolvedValueOnce(stored("v2"))
      .mockResolvedValueOnce(stored("v3"));
    vi.mocked(api.editQuestion).mockRejectedValue({});
    renderAt("questions/q1");
    await choose(mp4);
    await waitFor(() => expect(files.getFileMediaUrl).toHaveBeenLastCalledWith("v2"));
    await choose(mp4);
    await waitFor(() => expect(files.deleteFile).toHaveBeenLastCalledWith("v2"));
    await save();
    expect(await screen.findByText("Couldn't save the question.")).toBeInTheDocument();
    expect(files.deleteFile).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(files.deleteFile).toHaveBeenLastCalledWith("v3"));
    expect(files.deleteFile).toHaveBeenCalledTimes(2);
  });

  it("cancels an upload, and refuses another file type", async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(files.uploadMediaFile).mockImplementation((_file, options) => {
      signal = options?.signal;
      return new Promise(() => {});
    });
    renderAt("questions/q1");
    await choose(new File(["x"], "a.mov", { type: "video/quicktime" }));
    expect(await screen.findByText("Choose an MP4 video.")).toBeInTheDocument();
    expect(files.uploadMediaFile).not.toHaveBeenCalled();

    await choose(mp4);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel upload" }));
    expect(signal?.aborted).toBe(true);
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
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
