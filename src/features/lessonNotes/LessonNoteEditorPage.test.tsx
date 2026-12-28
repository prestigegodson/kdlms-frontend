import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as filesApi from "@/api/files";
import * as lessonNotesApi from "@/api/lessonNotes";
import { LessonNoteEditorPage } from "@/features/lessonNotes/LessonNoteEditorPage";
import { LESSON_NOTE_FIELD_HELP } from "@/features/lessonNotes/lessonNoteFieldHelp";
import { EMPTY_CONTENT } from "@/features/lessonNotes/lessonNoteFormState";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";

// jsdom doesn't implement the layout/geometry APIs ProseMirror's EditorView uses for mouse-driven
// caret placement and scroll-into-view - see RichTextField.test.tsx's identical note. Needed here
// once the format toggle renders a real `LessonNoteDocumentEditor` (Phase 16G).
beforeAll(() => {
  document.elementFromPoint = () => null;
  Range.prototype.getBoundingClientRect = () =>
    ({
      top: 0,
      left: 0,
      bottom: 0,
      right: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON() {},
    }) as DOMRect;
  Range.prototype.getClientRects = () =>
    ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
});

vi.mock("@/api/lessonNotes", async () => {
  const actual = await vi.importActual<typeof import("@/api/lessonNotes")>("@/api/lessonNotes");
  return {
    ...actual,
    getLessonNote: vi.fn(),
    saveLessonNote: vi.fn(),
    saveClassWeekNote: vi.fn(),
    getClassWeekGrid: vi.fn(),
  };
});

vi.mock("@/api/files", async () => {
  const actual = await vi.importActual<typeof import("@/api/files")>("@/api/files");
  return { ...actual, uploadFile: vi.fn(), downloadFile: vi.fn() };
});

function renderNewNote(
  role: "TEACHER" | "SCHOOL_ADMIN" = "TEACHER",
  entry = "/school/lesson-notes/new?subjectId=s1&termId=t1&weekNumber=3",
) {
  resetAuthStore();
  useAuthStore.setState({
    user: {
      id: "user-1",
      email: "teacher@school.example",
      firstName: "A",
      lastName: "B",
      role,
      schoolId: "school-1",
    },
    accessToken: "access",
    refreshToken: "refresh",
  });
  const router = createMemoryRouter(
    [{ path: "/school/lesson-notes/:noteId", element: <LessonNoteEditorPage /> }],
    { initialEntries: [entry] },
  );
  render(<RouterProvider router={router} />);
}

/** A saved draft in the structured form. New notes start in upload mode, so only existing ones use it. */
function renderStructuredNote() {
  vi.mocked(lessonNotesApi.getLessonNote).mockResolvedValue({
    id: "note-1",
    branchId: "b1",
    subjectId: "s1",
    subjectName: "Mathematics",
    levelId: "level-1",
    levelName: "Primary",
    termId: "t1",
    weekNumber: 3,
    topic: "Fractions",
    content: { ...EMPTY_CONTENT, mode: "STRUCTURED", evaluation: "Solve three problems" },
    status: "DRAFT",
    aiGenerated: false,
    updatedByName: null,
    updatedAt: "2026-10-01T08:00:00Z",
    review: {
      submittedAt: null,
      submittedByName: null,
      reviewedAt: null,
      reviewedByName: null,
      reviewComment: null,
    },
    actions: {
      canEdit: true,
      canSubmit: true,
      canWithdraw: false,
      canReview: false,
      canReopen: false,
    },
    classId: null,
    className: null,
  });
  renderNewNote("TEACHER", "/school/lesson-notes/note-1?subjectId=s1&termId=t1&weekNumber=3");
}

describe("LessonNoteEditorPage field descriptions", () => {
  it("shows a description above a StringListField-backed field", async () => {
    renderStructuredNote();

    expect(await screen.findByText(LESSON_NOTE_FIELD_HELP.objectives)).toBeInTheDocument();
  });

  it("shows a description above a plain FormField and wires aria-describedby", async () => {
    renderStructuredNote();

    expect(await screen.findByText(LESSON_NOTE_FIELD_HELP.evaluation)).toBeInTheDocument();
    const evaluation = screen.getByLabelText("Evaluation");
    expect(evaluation).toHaveAttribute("aria-describedby", "lesson-note-evaluation-description");
  });

  it("hides descriptions in preview mode", async () => {
    renderStructuredNote();
    await screen.findByText(LESSON_NOTE_FIELD_HELP.evaluation);

    await userEvent.click(screen.getByRole("button", { name: "Preview" }));

    expect(screen.queryByText(LESSON_NOTE_FIELD_HELP.evaluation)).not.toBeInTheDocument();
  });
});

// A new note is uploaded or typed as a document. The structured form still opens for notes saved in it.
describe("LessonNoteEditorPage format toggle", () => {
  it("defaults a new note to an uploaded document", async () => {
    renderNewNote();

    expect(await screen.findByRole("button", { name: "Upload document" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Free-form document" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByRole("button", { name: "Structured form" })).not.toBeInTheDocument();
  });

  it("opens a note saved in the structured form with its content", async () => {
    renderStructuredNote();

    expect(await screen.findByLabelText("Evaluation")).toHaveValue("Solve three problems");
  });

  it("switches to the free-form document editor and back without losing what was typed", async () => {
    renderNewNote();
    await userEvent.click(await screen.findByRole("button", { name: "Free-form document" }));

    // No Preview toggle in document mode - the canvas is already WYSIWYG.
    expect(screen.queryByRole("button", { name: "Preview" })).not.toBeInTheDocument();
    await userEvent.type(await screen.findByLabelText("Lesson plan document"), "Halves");
    await userEvent.click(screen.getByRole("button", { name: "Upload document" }));
    expect(screen.queryByLabelText("Lesson plan document")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Free-form document" }));

    expect(await screen.findByLabelText("Lesson plan document")).toHaveTextContent("Halves");
  });

  it("offers to convert existing structured content once switched to document mode", async () => {
    renderStructuredNote();
    await userEvent.click(await screen.findByRole("button", { name: "Free-form document" }));

    expect(
      await screen.findByText(/hasn't been copied into this document yet/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Convert now" }));

    await waitFor(() => {
      const editable = screen.getByLabelText("Lesson plan document");
      expect(editable).toHaveTextContent("Solve three problems");
    });
    expect(screen.queryByText(/hasn't been copied into this document yet/)).not.toBeInTheDocument();
  });
});

// Lesson notes are branch-scoped: a new week opened from a SCHOOL_ADMIN's branch-filtered week
// grid carries `?branchId=`, which must reach the save so the note lands in that branch.
describe("LessonNoteEditorPage branch scoping", () => {
  it("forwards the week grid's branchId when saving a new note", async () => {
    vi.mocked(lessonNotesApi.saveLessonNote).mockRejectedValue(new Error("stop here"));
    renderNewNote(
      "SCHOOL_ADMIN",
      "/school/lesson-notes/new?subjectId=s1&termId=t1&weekNumber=3&branchId=b2",
    );
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Topic"), "Fractions");
    await user.click(screen.getByRole("button", { name: "Free-form document" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(lessonNotesApi.saveLessonNote).toHaveBeenCalledWith(
        "s1",
        "t1",
        3,
        expect.anything(),
        "b2",
      ),
    );
  });
});

// A whole-class note covers every subject of a class for one week - always a document.
describe("LessonNoteEditorPage whole-class note", () => {
  it("starts a new note as a blank document, without the structured form or AI, and saves by class", async () => {
    vi.mocked(lessonNotesApi.saveLessonNote).mockClear();
    vi.mocked(lessonNotesApi.getClassWeekGrid).mockResolvedValue({
      classId: "c1",
      className: "Primary 3A",
      levelId: "level-1",
      levelName: "Primary",
      branchId: "b1",
      subjectNames: ["English", "Mathematics"],
      weeks: [],
    });
    vi.mocked(lessonNotesApi.saveClassWeekNote).mockRejectedValue(new Error("stop here"));
    renderNewNote("TEACHER", "/school/lesson-notes/new?classId=c1&termId=t1&weekNumber=2");
    const user = userEvent.setup();

    expect(await screen.findByText("Primary 3A · All subjects")).toBeInTheDocument();
    expect((await screen.findByLabelText("Lesson plan document")).textContent).toBe("");
    expect(screen.queryByRole("button", { name: "Structured form" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate with AI" })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Topic"), "My Family");
    await user.type(screen.getByLabelText("Lesson plan document"), "Greetings");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(lessonNotesApi.saveClassWeekNote).toHaveBeenCalledWith(
        "c1",
        "t1",
        2,
        expect.objectContaining({
          topic: "My Family",
          content: expect.objectContaining({
            mode: "DOCUMENT",
            body: expect.stringContaining("Greetings"),
          }),
        }),
      ),
    );
    expect(lessonNotesApi.saveLessonNote).not.toHaveBeenCalled();
  });
});

describe("LessonNoteEditorPage uploaded document", () => {
  it("uploads a PDF as the note and saves it in upload mode", async () => {
    vi.mocked(filesApi.uploadFile).mockResolvedValue({
      fileId: "file-1",
      fileName: "plan.pdf",
      contentType: "application/pdf",
      sizeBytes: 1234,
    });
    vi.mocked(filesApi.downloadFile).mockReturnValue(new Promise(() => {}));
    vi.mocked(lessonNotesApi.saveLessonNote).mockReset().mockRejectedValue(new Error("stop here"));
    renderNewNote();
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Topic"), "Fractions");
    await user.click(screen.getByRole("button", { name: "Upload document" }));
    expect(screen.getByRole("button", { name: "Upload document" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByLabelText("Evaluation")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate with AI" })).not.toBeInTheDocument();

    // Saving with no file yet is refused client-side.
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(
      await screen.findByText("Upload a PDF or Word document before saving."),
    ).toBeInTheDocument();
    expect(lessonNotesApi.saveLessonNote).not.toHaveBeenCalled();

    const file = new File(["%PDF-1.7"], "plan.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Lesson note document"), file);
    expect(await screen.findByText("plan.pdf")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(lessonNotesApi.saveLessonNote).toHaveBeenCalledWith(
        "s1",
        "t1",
        3,
        expect.objectContaining({
          content: expect.objectContaining({ mode: "UPLOAD", fileId: "file-1" }),
        }),
        undefined,
      ),
    );
  });

  it("refuses a file that isn't a PDF or Word document", async () => {
    vi.mocked(filesApi.uploadFile).mockClear();
    renderNewNote();
    const user = userEvent.setup({ applyAccept: false });

    await screen.findByLabelText("Topic");
    await user.click(screen.getByRole("button", { name: "Upload document" }));
    await user.upload(
      screen.getByLabelText("Lesson note document"),
      new File(["x"], "notes.txt", { type: "text/plain" }),
    );

    expect(await screen.findByText(/Choose a PDF or Word document/)).toBeInTheDocument();
    expect(filesApi.uploadFile).not.toHaveBeenCalled();
  });
});
