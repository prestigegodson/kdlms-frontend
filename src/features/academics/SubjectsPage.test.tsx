import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as levelsApi from "@/api/levels";
import type { LevelView } from "@/api/levels";
import * as meApi from "@/api/me";
import type { TeacherSubjectAssignmentView } from "@/api/me";
import * as subjectGroupsApi from "@/api/subjectGroups";
import type { SubjectGroupView } from "@/api/subjectGroups";
import * as subjectsApi from "@/api/subjects";
import type { SubjectView } from "@/api/subjects";
import { SubjectsPage } from "@/features/academics/SubjectsPage";
import { resetAcademicContextStore, useAcademicContextStore } from "@/stores/academicContextStore";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { resetFeatureStore, useFeatureStore } from "@/stores/featureStore";
import { resetLevelStore } from "@/stores/levelStore";
import { resetTeacherScopeStore, useTeacherScopeStore } from "@/stores/teacherScopeStore";

vi.mock("@/api/subjects", async () => {
  const actual = await vi.importActual<typeof import("@/api/subjects")>("@/api/subjects");
  return {
    ...actual,
    listSubjects: vi.fn(),
    createSubject: vi.fn(),
    updateSubject: vi.fn(),
    activateSubject: vi.fn(),
    deactivateSubject: vi.fn(),
    deleteSubject: vi.fn(),
    bulkDeleteSubjects: vi.fn(),
    copySubjects: vi.fn(),
  };
});

vi.mock("@/api/me", async () => {
  const actual = await vi.importActual<typeof import("@/api/me")>("@/api/me");
  return { ...actual, listMySubjects: vi.fn() };
});

vi.mock("@/api/subjectGroups", async () => {
  const actual = await vi.importActual<typeof import("@/api/subjectGroups")>("@/api/subjectGroups");
  return {
    ...actual,
    listSubjectGroups: vi.fn(),
    createSubjectGroup: vi.fn(),
    renameSubjectGroup: vi.fn(),
    deleteSubjectGroup: vi.fn(),
  };
});

vi.mock("@/api/levels", async () => {
  const actual = await vi.importActual<typeof import("@/api/levels")>("@/api/levels");
  return { ...actual, listLevels: vi.fn() };
});

const PRIMARY_LEVEL: LevelView = {
  id: "level-1",
  baseLevel: "PRIMARY",
  displayName: "Primary",
  rank: 4,
  status: "ACTIVE",
  subjectCount: 0,
  classCount: 0,
  subjectGroupCount: 0,
};

const SECONDARY_LEVEL: LevelView = {
  id: "level-2",
  baseLevel: "SECONDARY",
  displayName: "Secondary",
  rank: 5,
  status: "ACTIVE",
  subjectCount: 0,
  classCount: 0,
  subjectGroupCount: 0,
};

const NURSERY_LEVEL: LevelView = { ...PRIMARY_LEVEL, baseLevel: "NURSERY", displayName: "Nursery" };

const SCIENCES_GROUP: SubjectGroupView = { id: "group-1", schoolId: "school-1", levelId: "level-1", name: "Sciences" };

const GROUPED_SUBJECT: SubjectView = {
  id: "subject-1",
  schoolId: "school-1",
  levelId: "level-1",
  name: "Basic Science",
  code: "BSC",
  subjectGroupId: "group-1",
  subjectGroupName: "Sciences",
  termNumbers: [1, 2, 3],
  selective: false,
  graded: true,
  assessmentPeriods: "BOTH",
  status: "ACTIVE",
};

const UNGROUPED_SUBJECT: SubjectView = {
  id: "subject-2",
  schoolId: "school-1",
  levelId: "level-1",
  name: "Mathematics",
  code: "MTH",
  termNumbers: [1, 2, 3],
  selective: false,
  graded: true,
  assessmentPeriods: "BOTH",
  status: "ACTIVE",
};

const TERM_THREE_ONLY_SUBJECT: SubjectView = {
  id: "subject-3",
  schoolId: "school-1",
  levelId: "level-1",
  name: "Project Work",
  termNumbers: [3],
  selective: false,
  graded: true,
  assessmentPeriods: "BOTH",
  status: "ACTIVE",
};

const SOURCE_PHYSICS: SubjectView = {
  id: "subject-10",
  schoolId: "school-1",
  levelId: "level-2",
  name: "Physics",
  code: "PHY",
  termNumbers: [1, 2, 3],
  selective: false,
  graded: true,
  assessmentPeriods: "BOTH",
  status: "ACTIVE",
};

const SOURCE_CHEMISTRY: SubjectView = {
  id: "subject-11",
  schoolId: "school-1",
  levelId: "level-2",
  name: "Chemistry",
  code: "CHM",
  termNumbers: [1, 2, 3],
  selective: false,
  graded: true,
  assessmentPeriods: "BOTH",
  status: "ACTIVE",
};

function mockSubjects(subjects: SubjectView[]) {
  vi.mocked(subjectsApi.listSubjects).mockResolvedValue({
    content: subjects,
    totalElements: subjects.length,
    totalPages: 1,
    number: 0,
    size: 50,
  });
}

function renderAsSchoolAdmin() {
  resetAuthStore();
  useAuthStore.setState({
    user: {
      id: "user-1",
      email: "admin@school.example",
      firstName: "Ada",
      lastName: "Obi",
      role: "SCHOOL_ADMIN",
      schoolId: "school-1",
    },
    accessToken: "access",
    refreshToken: "refresh",
  });
  const router = createMemoryRouter([{ path: "/", element: <SubjectsPage /> }], { initialEntries: ["/"] });
  render(<RouterProvider router={router} />);
}

function renderAsBranchAdmin() {
  resetAuthStore();
  useAuthStore.setState({
    user: {
      id: "user-2",
      email: "branch@school.example",
      firstName: "Bola",
      lastName: "Ade",
      role: "BRANCH_ADMIN",
      schoolId: "school-1",
      branchId: "branch-1",
    },
    accessToken: "access",
    refreshToken: "refresh",
  });
  const router = createMemoryRouter([{ path: "/", element: <SubjectsPage /> }], { initialEntries: ["/"] });
  render(<RouterProvider router={router} />);
}

function renderAsTeacher() {
  resetAuthStore();
  useAuthStore.setState({
    user: {
      id: "teacher-1",
      email: "sonia@school.example",
      firstName: "Sonia",
      lastName: "B",
      role: "TEACHER",
      schoolId: "school-1",
      branchId: "branch-1",
    },
    accessToken: "access",
    refreshToken: "refresh",
  });
  const router = createMemoryRouter(
    [
      { path: "/", element: <SubjectsPage /> },
      { path: "/school/*", element: <div>destination</div> },
    ],
    { initialEntries: ["/"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const TERM_ONE_ASSIGNMENT: TeacherSubjectAssignmentView = {
  classId: "class-1",
  className: "Little Star 1",
  levelId: "level-1",
  levelName: "Primary",
  subjectId: "subject-2",
  subjectName: "Mathematics",
  subjectTeacher: true,
};

const SAME_SUBJECT_OTHER_CLASS: TeacherSubjectAssignmentView = {
  classId: "class-2",
  className: "Little Star 2",
  levelId: "level-1",
  levelName: "Primary",
  subjectId: "subject-2",
  subjectName: "Mathematics",
  subjectTeacher: true,
};

describe("SubjectsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetTeacherScopeStore();
    resetLevelStore();
    resetFeatureStore();
    resetAcademicContextStore();
    vi.mocked(levelsApi.listLevels).mockResolvedValue([PRIMARY_LEVEL, SECONDARY_LEVEL]);
    vi.mocked(subjectGroupsApi.listSubjectGroups).mockResolvedValue([SCIENCES_GROUP]);
  });

  it("sections an early-years level's learning areas by subject, with ungrouped ones trailing", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    mockSubjects([GROUPED_SUBJECT, UNGROUPED_SUBJECT]);

    renderAsSchoolAdmin();

    expect(await screen.findByText("Basic Science")).toBeInTheDocument();
    expect(screen.getByText("Sciences", { selector: "div" })).toBeInTheDocument();
    expect(screen.getByText("No subject", { selector: "div" })).toBeInTheDocument();
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
  });

  it("filters an early-years level's learning areas by subject", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    mockSubjects([GROUPED_SUBJECT, UNGROUPED_SUBJECT]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText("Basic Science");
    const filter = await screen.findByLabelText("Subject");

    await user.selectOptions(filter, "Sciences");
    expect(screen.getByText("Basic Science")).toBeInTheDocument();
    expect(screen.queryByText("Mathematics")).not.toBeInTheDocument();

    await user.selectOptions(filter, "No subject");
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
    expect(screen.queryByText("Basic Science")).not.toBeInTheDocument();

    await user.selectOptions(filter, "All subjects");
    expect(screen.getByText("Basic Science")).toBeInTheDocument();
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
  });

  it("shows an empty state when the filtered subject has no learning areas", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    vi.mocked(subjectGroupsApi.listSubjectGroups).mockResolvedValue([
      SCIENCES_GROUP,
      { ...SCIENCES_GROUP, id: "group-2", name: "Languages" },
    ]);
    mockSubjects([GROUPED_SUBJECT]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText("Basic Science");
    expect(screen.queryByRole("option", { name: "No subject" })).not.toBeInTheDocument();

    await user.selectOptions(await screen.findByLabelText("Subject"), "Languages");
    expect(screen.getByText("No learning areas in this subject")).toBeInTheDocument();
    expect(screen.queryByText("Basic Science")).not.toBeInTheDocument();
  });

  it("hides the subject filter on an early-years level that has no subjects (groups) yet", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    vi.mocked(subjectGroupsApi.listSubjectGroups).mockResolvedValue([]);
    mockSubjects([GROUPED_SUBJECT, UNGROUPED_SUBJECT]);

    renderAsSchoolAdmin();
    await screen.findByText("Basic Science");
    await waitFor(() => expect(subjectGroupsApi.listSubjectGroups).toHaveBeenCalled());

    expect(screen.queryByLabelText("Subject")).not.toBeInTheDocument();
  });

  it("creates an early-years learning area in the selected subject", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    mockSubjects([]);
    vi.mocked(subjectsApi.createSubject).mockResolvedValue(GROUPED_SUBJECT);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No learning areas yet/);

    await user.click(screen.getByRole("button", { name: "Add learning area" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Basic Science");
    await user.selectOptions(within(dialog).getByLabelText("Subject"), "Sciences");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(subjectsApi.createSubject).toHaveBeenCalledWith({
      levelId: "level-1",
      name: "Basic Science",
      code: undefined,
      subjectGroupId: "group-1",
      termNumbers: [1, 2, 3],
      selective: false,
      graded: true,
      assessmentPeriods: "BOTH",
    });
  });

  it("shows each subject's configured terms, defaulting new subjects to every term", async () => {
    mockSubjects([TERM_THREE_ONLY_SUBJECT, UNGROUPED_SUBJECT]);

    renderAsSchoolAdmin();

    expect(await screen.findByText("Project Work")).toBeInTheDocument();
    expect(screen.getByText("T3")).toBeInTheDocument();
    expect(screen.getByText("All terms")).toBeInTheDocument();
  });

  it("creates a subject restricted to a single term", async () => {
    mockSubjects([]);
    vi.mocked(subjectsApi.createSubject).mockResolvedValue(TERM_THREE_ONLY_SUBJECT);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No subjects yet/);

    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Project Work");
    await user.click(within(dialog).getByLabelText("Term 1"));
    await user.click(within(dialog).getByLabelText("Term 2"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(subjectsApi.createSubject).toHaveBeenCalledWith({
      levelId: "level-1",
      name: "Project Work",
      code: undefined,
      subjectGroupId: undefined,
      termNumbers: [3],
      selective: false,
      graded: true,
      assessmentPeriods: "BOTH",
    });
  });

  it("creates a subject marked selective", async () => {
    mockSubjects([]);
    const selectiveSubject: SubjectView = { ...UNGROUPED_SUBJECT, id: "subject-4", selective: true };
    vi.mocked(subjectsApi.createSubject).mockResolvedValue(selectiveSubject);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No subjects yet/);

    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Mathematics");
    await user.click(within(dialog).getByLabelText(/Selective/));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(subjectsApi.createSubject).toHaveBeenCalledWith({
      levelId: "level-1",
      name: "Mathematics",
      code: undefined,
      subjectGroupId: undefined,
      termNumbers: [1, 2, 3],
      selective: true,
      graded: true,
      assessmentPeriods: "BOTH",
    });
  });

  it("creates a subject marked non-graded", async () => {
    mockSubjects([]);
    vi.mocked(subjectsApi.createSubject).mockResolvedValue({ ...UNGROUPED_SUBJECT, id: "subject-5", graded: false });
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No subjects yet/);

    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Assembly");
    await user.click(within(dialog).getByLabelText(/Non-graded/));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(subjectsApi.createSubject).toHaveBeenCalledWith({
      levelId: "level-1",
      name: "Assembly",
      code: undefined,
      subjectGroupId: undefined,
      termNumbers: [1, 2, 3],
      selective: false,
      graded: false,
      assessmentPeriods: "BOTH",
    });
  });

  it("badges a non-graded subject in the list", async () => {
    mockSubjects([{ ...UNGROUPED_SUBJECT, graded: false }]);

    renderAsSchoolAdmin();

    expect(await screen.findByText("Mathematics")).toBeInTheDocument();
    expect(screen.getByText("Non-graded", { selector: "span" })).toBeInTheDocument();
  });

  it("creates an exam-only subject", async () => {
    mockSubjects([]);
    vi.mocked(subjectsApi.createSubject).mockResolvedValue({
      ...UNGROUPED_SUBJECT,
      id: "subject-6",
      assessmentPeriods: "EXAM_ONLY",
    });
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No subjects yet/);

    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Practicals");
    await user.selectOptions(within(dialog).getByLabelText("Assessed in"), "EXAM_ONLY");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(subjectsApi.createSubject).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Practicals", graded: true, assessmentPeriods: "EXAM_ONLY" }),
    );
  });

  it("hides the assessed-in choice for a non-graded subject", async () => {
    mockSubjects([]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No subjects yet/);

    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Assessed in")).toBeInTheDocument();

    await user.click(within(dialog).getByLabelText(/Non-graded/));
    expect(within(dialog).queryByLabelText("Assessed in")).not.toBeInTheDocument();
  });

  it("badges a midterm-only subject in the list", async () => {
    mockSubjects([{ ...UNGROUPED_SUBJECT, assessmentPeriods: "MIDTERM_ONLY" }]);

    renderAsSchoolAdmin();

    expect(await screen.findByText("Mathematics")).toBeInTheDocument();
    expect(screen.getByText("Midterm only", { selector: "span" })).toBeInTheDocument();
  });

  it("filters subjects by the period they're graded in, showing non-graded ones only under All", async () => {
    mockSubjects([
      UNGROUPED_SUBJECT,
      { ...TERM_THREE_ONLY_SUBJECT, assessmentPeriods: "MIDTERM_ONLY" },
      { ...GROUPED_SUBJECT, subjectGroupId: undefined, subjectGroupName: undefined, assessmentPeriods: "EXAM_ONLY" },
      { ...SOURCE_PHYSICS, levelId: "level-1", graded: false },
    ]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText("Mathematics");
    const filter = screen.getByLabelText("Graded in");

    await user.selectOptions(filter, "Midterm only");
    expect(screen.getByText("Project Work")).toBeInTheDocument();
    expect(screen.queryByText("Mathematics")).not.toBeInTheDocument();
    expect(screen.queryByText("Basic Science")).not.toBeInTheDocument();
    expect(screen.queryByText("Physics")).not.toBeInTheDocument();

    await user.selectOptions(filter, "Exam only");
    expect(screen.getByText("Basic Science")).toBeInTheDocument();
    expect(screen.queryByText("Project Work")).not.toBeInTheDocument();
    expect(screen.queryByText("Physics")).not.toBeInTheDocument();

    await user.selectOptions(filter, "Midterm and exam");
    expect(screen.getByText("Mathematics")).toBeInTheDocument();
    expect(screen.queryByText("Basic Science")).not.toBeInTheDocument();
    expect(screen.queryByText("Physics")).not.toBeInTheDocument();

    await user.selectOptions(filter, "All");
    for (const name of ["Mathematics", "Project Work", "Basic Science", "Physics"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });

  it("shows a no-match state when no subject is graded in the chosen period", async () => {
    mockSubjects([UNGROUPED_SUBJECT]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText("Mathematics");

    await user.selectOptions(screen.getByLabelText("Graded in"), "Exam only");
    expect(screen.getByText("No subjects match these filters")).toBeInTheDocument();
    expect(screen.queryByText("Mathematics")).not.toBeInTheDocument();
  });

  it("badges a selective subject in the list", async () => {
    mockSubjects([{ ...UNGROUPED_SUBJECT, selective: true }]);

    renderAsSchoolAdmin();

    expect(await screen.findByText("Mathematics")).toBeInTheDocument();
    expect(screen.getByText("Selective", { selector: "span" })).toBeInTheDocument();
  });

  it("refuses to save a subject with no terms selected", async () => {
    mockSubjects([]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No subjects yet/);

    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Project Work");
    await user.click(within(dialog).getByLabelText("Term 1"));
    await user.click(within(dialog).getByLabelText("Term 2"));
    await user.click(within(dialog).getByLabelText("Term 3"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await within(dialog).findByText("Select at least one term.")).toBeInTheDocument();
    expect(subjectsApi.createSubject).not.toHaveBeenCalled();
  });

  it("deactivates an active subject", async () => {
    mockSubjects([UNGROUPED_SUBJECT]);
    vi.mocked(subjectsApi.deactivateSubject).mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText("Mathematics");

    await user.click(screen.getByRole("button", { name: "Deactivate" }));

    expect(subjectsApi.deactivateSubject).toHaveBeenCalledWith("subject-2");
  });

  it("deletes a subject after confirming in the dialog, then reloads the list", async () => {
    mockSubjects([UNGROUPED_SUBJECT]);
    vi.mocked(subjectsApi.deleteSubject).mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText("Mathematics");

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(subjectsApi.deleteSubject).toHaveBeenCalledWith("subject-2");
    expect(subjectsApi.listSubjects).toHaveBeenCalledTimes(2);
  });

  it("renders the server's 422 message inside the dialog when the delete is rejected", async () => {
    mockSubjects([UNGROUPED_SUBJECT]);
    vi.mocked(subjectsApi.deleteSubject).mockRejectedValue(
      new ApiError(422, "'Mathematics' has recorded assessments and can no longer be deleted - deactivate it instead."),
    );
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText("Mathematics");

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await within(dialog).findByText(
        "'Mathematics' has recorded assessments and can no longer be deleted - deactivate it instead.",
      ),
    ).toBeInTheDocument();
  });

  it("shows no Delete button for a BRANCH_ADMIN, unlike Edit and Deactivate", async () => {
    mockSubjects([UNGROUPED_SUBJECT]);

    renderAsBranchAdmin();
    await screen.findByText("Mathematics");

    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deactivate" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("creates an early-years subject from the manage dialog", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    mockSubjects([]);
    vi.mocked(subjectGroupsApi.createSubjectGroup).mockResolvedValue(SCIENCES_GROUP);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No learning areas yet/);

    await user.click(screen.getByRole("button", { name: "Manage subjects" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Sciences")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("New subject name"), "Languages");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));

    expect(subjectGroupsApi.createSubjectGroup).toHaveBeenCalledWith({ levelId: "level-1", name: "Languages" });
  });

  it("deletes an early-years subject after inline confirmation", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    mockSubjects([]);
    vi.mocked(subjectGroupsApi.deleteSubjectGroup).mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderAsSchoolAdmin();
    await screen.findByText(/No learning areas yet/);

    await user.click(screen.getByRole("button", { name: "Manage subjects" }));
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    expect(subjectGroupsApi.deleteSubjectGroup).toHaveBeenCalledWith("group-1");
  });

  it("calls subjects learning areas and groups subjects on an early-years level", async () => {
    vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    mockSubjects([GROUPED_SUBJECT, UNGROUPED_SUBJECT]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();

    expect(await screen.findByText("Basic Science")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Learning areas" })).toBeInTheDocument();
    expect(screen.getByText("No subject", { selector: "div" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Manage subjects" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add learning area" }));
    const dialog = await screen.findByRole("dialog", { name: "Add learning area" });
    expect(within(dialog).getByLabelText("Subject")).toBeInTheDocument();
  });

  describe("bulk delete of learning areas", () => {
    beforeEach(() => {
      vi.mocked(levelsApi.listLevels).mockResolvedValue([NURSERY_LEVEL, SECONDARY_LEVEL]);
    });

    it("selects a whole section, confirms, deletes the selection and reloads", async () => {
      mockSubjects([GROUPED_SUBJECT, UNGROUPED_SUBJECT]);
      vi.mocked(subjectsApi.bulkDeleteSubjects).mockResolvedValue({
        outcomes: [{ subjectId: "subject-1", success: true }],
      });
      const user = userEvent.setup();

      renderAsSchoolAdmin();
      await screen.findByText("Basic Science");
      expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();

      await user.click(screen.getByLabelText("Select all in Sciences"));
      const toolbar = screen.getByRole("toolbar");
      expect(within(toolbar).getByText("1 selected")).toBeInTheDocument();

      await user.click(within(toolbar).getByRole("button", { name: "Delete selected" }));
      const dialog = await screen.findByRole("dialog", { name: "Delete 1 learning area?" });
      expect(within(dialog).getByText("Basic Science")).toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: "Delete" }));

      expect(subjectsApi.bulkDeleteSubjects).toHaveBeenCalledWith(["subject-1"]);
      expect(await screen.findByRole("dialog", { name: "Learning areas deleted" })).toHaveTextContent(
        "Deleted 1 of 1.",
      );
      expect(subjectsApi.listSubjects).toHaveBeenCalledTimes(2);
    });

    it("lists each learning area that couldn't be deleted with the server's reason", async () => {
      mockSubjects([GROUPED_SUBJECT, UNGROUPED_SUBJECT]);
      vi.mocked(subjectsApi.bulkDeleteSubjects).mockResolvedValue({
        outcomes: [
          { subjectId: "subject-1", success: true },
          { subjectId: "subject-2", success: false, message: "'Mathematics' has recorded assessments" },
        ],
      });
      const user = userEvent.setup();

      renderAsSchoolAdmin();
      await screen.findByText("Basic Science");

      await user.click(screen.getByLabelText("Select Basic Science"));
      await user.click(screen.getByLabelText("Select Mathematics"));
      await user.click(screen.getByRole("button", { name: "Delete selected" }));
      const dialog = await screen.findByRole("dialog", { name: "Delete 2 learning areas?" });
      await user.click(within(dialog).getByRole("button", { name: "Delete" }));

      expect(subjectsApi.bulkDeleteSubjects).toHaveBeenCalledWith(["subject-1", "subject-2"]);
      const result = await screen.findByRole("dialog", { name: "Some learning areas weren't deleted" });
      expect(result).toHaveTextContent("Deleted 1 of 2.");
      expect(result).toHaveTextContent("Mathematics: 'Mathematics' has recorded assessments");
    });

    it("offers no selection to a BRANCH_ADMIN", async () => {
      mockSubjects([GROUPED_SUBJECT]);

      renderAsBranchAdmin();
      await screen.findByText("Basic Science");

      expect(screen.queryByLabelText("Select Basic Science")).not.toBeInTheDocument();
    });
  });

  it("offers no bulk selection on a primary/secondary level", async () => {
    mockSubjects([UNGROUPED_SUBJECT]);

    renderAsSchoolAdmin();
    await screen.findByText("Mathematics");

    expect(screen.queryByLabelText("Select Mathematics")).not.toBeInTheDocument();
  });

  it("shows a flat subject list with no group controls on a primary/secondary level", async () => {
    mockSubjects([GROUPED_SUBJECT, UNGROUPED_SUBJECT]);
    const user = userEvent.setup();

    renderAsSchoolAdmin();

    expect(await screen.findByText("Basic Science")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Subjects" })).toBeInTheDocument();
    expect(screen.queryByText("Sciences")).not.toBeInTheDocument();
    expect(screen.queryByText("Ungrouped")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage groups" })).not.toBeInTheDocument();
    expect(subjectGroupsApi.listSubjectGroups).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Group")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add subject" }));
    const dialog = await screen.findByRole("dialog", { name: "Add subject" });
    expect(within(dialog).queryByLabelText("Group")).not.toBeInTheDocument();
  });

  it("shows the current term for a TEACHER's already server-filtered subject list", async () => {
    vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT]);
    useTeacherScopeStore.setState({
      status: "loaded",
      capabilities: {
        isClassTeacher: false,
        classTeacherClassIds: [],
        subjectTeacherClassIds: ["class-1"], headOfLevelIds: [],
        currentTermNumber: 1,
        currentTermName: "First Term",
      },
    });

    renderAsTeacher();

    expect(await screen.findByText("Mathematics")).toBeInTheDocument();
    expect(screen.getByText("Showing subjects for First Term.")).toBeInTheDocument();
  });

  it("badges a subject the TEACHER sees only as the class teacher", async () => {
    vi.mocked(meApi.listMySubjects).mockResolvedValue([
      TERM_ONE_ASSIGNMENT,
      { ...TERM_ONE_ASSIGNMENT, subjectId: "subject-3", subjectName: "English", subjectTeacher: false },
    ]);

    renderAsTeacher();

    const englishRow = (await screen.findByText("English")).closest("tr");
    const mathsRow = screen.getByText("Mathematics").closest("tr");
    expect(englishRow).not.toBeNull();
    expect(within(englishRow as HTMLElement).getByText("Class teacher")).toBeInTheDocument();
    expect(within(mathsRow as HTMLElement).queryByText("Class teacher")).not.toBeInTheDocument();
  });

  it("warns a TEACHER when the school has not set a current term", async () => {
    vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT]);
    useTeacherScopeStore.setState({
      status: "loaded",
      capabilities: {
        isClassTeacher: false,
        classTeacherClassIds: [],
        subjectTeacherClassIds: ["class-1"],
        headOfLevelIds: [],
      },
    });

    renderAsTeacher();

    expect(await screen.findByText("Mathematics")).toBeInTheDocument();
    expect(
      screen.getByText("Your school has not set a current term - showing all your subjects."),
    ).toBeInTheDocument();
  });

  describe("MySubjects filters", () => {
    const SECONDARY_ASSIGNMENT: TeacherSubjectAssignmentView = {
      classId: "class-3",
      className: "JSS 1A",
      levelId: "level-2",
      levelName: "Secondary",
      subjectId: "subject-4",
      subjectName: "Physics",
      subjectTeacher: true,
    };

    function optionNames(select: HTMLElement) {
      return within(select)
        .getAllByRole("option")
        .map((option) => option.textContent);
    }

    beforeEach(() => {
      vi.mocked(meApi.listMySubjects).mockResolvedValue([
        TERM_ONE_ASSIGNMENT,
        SAME_SUBJECT_OTHER_CLASS,
        SECONDARY_ASSIGNMENT,
      ]);
    });

    it("narrows rows and classroom options to the selected class", async () => {
      const user = userEvent.setup();
      renderAsTeacher();
      await screen.findByText("Physics");

      await user.selectOptions(screen.getByLabelText("Class"), "level-2");

      expect(screen.getByText("Physics")).toBeInTheDocument();
      expect(screen.queryByText("Mathematics")).not.toBeInTheDocument();
      expect(optionNames(screen.getByLabelText("Classroom"))).toEqual(["All classrooms", "JSS 1A"]);
    });

    it("narrows rows to the selected classroom", async () => {
      const user = userEvent.setup();
      renderAsTeacher();
      await screen.findByText("Physics");

      await user.selectOptions(screen.getByLabelText("Classroom"), "class-2");

      const rows = screen.getAllByRole("row").slice(1);
      expect(rows).toHaveLength(1);
      expect(within(rows[0]).getByText("Little Star 2")).toBeInTheDocument();
    });

    it("clears a classroom that doesn't belong to a newly selected class", async () => {
      const user = userEvent.setup();
      renderAsTeacher();
      await screen.findByText("Physics");

      await user.selectOptions(screen.getByLabelText("Classroom"), "class-1");
      await user.selectOptions(screen.getByLabelText("Class"), "level-2");

      expect(screen.getByLabelText("Classroom")).toHaveValue("");
      expect(screen.getByText("Physics")).toBeInTheDocument();
    });

    it("resets the classroom to all classrooms when All classes is selected", async () => {
      const user = userEvent.setup();
      renderAsTeacher();
      await screen.findByText("Physics");

      await user.selectOptions(screen.getByLabelText("Class"), "level-1");
      await user.selectOptions(screen.getByLabelText("Classroom"), "class-2");
      await user.selectOptions(screen.getByLabelText("Class"), "");

      expect(screen.getByLabelText("Classroom")).toHaveValue("");
      expect(screen.getAllByRole("row").slice(1)).toHaveLength(3);
    });

    it("narrows rows to subjects whose name matches the search, ignoring case", async () => {
      const user = userEvent.setup();
      renderAsTeacher();
      await screen.findByText("Physics");

      await user.type(screen.getByLabelText("Search"), "phys");

      await waitFor(() => expect(screen.queryByText("Mathematics")).not.toBeInTheDocument());
      const rows = screen.getAllByRole("row").slice(1);
      expect(rows).toHaveLength(1);
      expect(within(rows[0]).getByText("Physics")).toBeInTheDocument();
    });

    it("combines the search with the classroom filter", async () => {
      const user = userEvent.setup();
      renderAsTeacher();
      await screen.findByText("Physics");

      await user.type(screen.getByLabelText("Search"), "math");
      await waitFor(() => expect(screen.queryByText("Physics")).not.toBeInTheDocument());
      expect(screen.getAllByRole("row").slice(1)).toHaveLength(2);

      await user.selectOptions(screen.getByLabelText("Classroom"), "class-2");

      const rows = screen.getAllByRole("row").slice(1);
      expect(rows).toHaveLength(1);
      expect(within(rows[0]).getByText("Little Star 2")).toBeInTheDocument();
    });

    it("shows the no-match state when no subject matches the search", async () => {
      const user = userEvent.setup();
      renderAsTeacher();
      await screen.findByText("Physics");

      await user.type(screen.getByLabelText("Search"), "chemistry");

      expect(await screen.findByText("No subjects match these filters")).toBeInTheDocument();
    });
  });

  describe("MySubjects row actions", () => {
    function entitleEverything() {
      useFeatureStore.setState({ lessonNotes: true, takeHomeQuiz: true, onDemandLearning: true });
      useAcademicContextStore.setState({ currentTermId: "term-1" });
    }

    async function openMenu(name = "Actions for Mathematics in Little Star 1") {
      const user = userEvent.setup();
      await user.click(await screen.findByRole("button", { name }));
      return user;
    }

    it("navigates to the pre-filtered score sheet for Record assessment", async () => {
      entitleEverything();
      vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT]);
      const router = renderAsTeacher();

      const user = await openMenu();
      await user.click(screen.getByRole("menuitem", { name: "Record assessment" }));

      expect(router.state.location.pathname).toBe("/school/assessments");
      expect(router.state.location.search).toBe("?classId=class-1&subjectId=subject-2");
    });

    it("carries only the subject for Lesson notes - lesson notes are level-scoped, not class-scoped", async () => {
      entitleEverything();
      vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT]);
      const router = renderAsTeacher();

      const user = await openMenu();
      await user.click(screen.getByRole("menuitem", { name: "Lesson notes" }));

      expect(router.state.location.pathname).toBe("/school/lesson-notes");
      expect(router.state.location.search).toBe("?subjectId=subject-2");
    });

    it("New quiz opens the editor directly with a real termId, resolved from academicContextStore", async () => {
      entitleEverything();
      vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT]);
      const router = renderAsTeacher();

      const user = await openMenu();
      await user.click(screen.getByRole("menuitem", { name: "New quiz" }));

      expect(router.state.location.pathname).toBe("/school/take-home-quizzes/new");
      const params = new URLSearchParams(router.state.location.search);
      expect(params.get("classId")).toBe("class-1");
      expect(params.get("subjectId")).toBe("subject-2");
      expect(params.get("termId")).toBe("term-1");
    });

    it("hides New quiz (but keeps the quiz list) when the school has no current term", async () => {
      useFeatureStore.setState({ lessonNotes: true, takeHomeQuiz: true, onDemandLearning: true });
      // currentTermId left null - resetAcademicContextStore's default.
      vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT]);
      renderAsTeacher();

      await openMenu();

      expect(screen.queryByRole("menuitem", { name: "New quiz" })).not.toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "CBT/Quizzes" })).toBeInTheDocument();
    });

    it("hides every packaged item on an unentitled school, keeping Record assessment", async () => {
      // Every featureStore flag defaults false via resetFeatureStore() in beforeEach.
      vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT]);
      renderAsTeacher();

      await openMenu();

      expect(screen.getByRole("menuitem", { name: "Record assessment" })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Lesson notes" })).not.toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "CBT/Quizzes" })).not.toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "New quiz" })).not.toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Learning resources" })).not.toBeInTheDocument();
    });

    it("gives each row its own disambiguated Actions trigger when a subject repeats across classes", async () => {
      entitleEverything();
      vi.mocked(meApi.listMySubjects).mockResolvedValue([TERM_ONE_ASSIGNMENT, SAME_SUBJECT_OTHER_CLASS]);
      renderAsTeacher();

      expect(await screen.findByRole("button", { name: "Actions for Mathematics in Little Star 1" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Actions for Mathematics in Little Star 2" })).toBeInTheDocument();
    });
  });

  describe("copying subjects from another level", () => {
    function mockSubjectsByLevel() {
      vi.mocked(subjectsApi.listSubjects).mockImplementation((levelId?: string) => {
        const content = levelId === "level-2" ? [SOURCE_PHYSICS, SOURCE_CHEMISTRY] : [];
        return Promise.resolve({ content, totalElements: content.length, totalPages: 1, number: 0, size: 200 });
      });
    }

    it("pre-selects every active subject from the chosen source level, deselecting one omits it from the request", async () => {
      mockSubjectsByLevel();
      vi.mocked(subjectsApi.copySubjects).mockResolvedValue({
        outcomes: [{ sourceSubjectId: "subject-10", createdSubjectId: "subject-20", success: true }],
      });
      const user = userEvent.setup();

      renderAsSchoolAdmin();
      await screen.findByText(/No subjects yet/);

      await user.click(screen.getByRole("button", { name: "Copy from class…" }));
      const dialog = await screen.findByRole("dialog", { name: "Copy subjects to Primary" });

      await user.selectOptions(within(dialog).getByLabelText("Copy from class"), "Secondary");
      await within(dialog).findByText("Physics");
      expect(within(dialog).getByLabelText("Select all 2")).toBeChecked();

      await user.click(within(dialog).getByLabelText(/Chemistry/));
      await user.click(within(dialog).getByRole("button", { name: "Copy" }));

      expect(subjectsApi.copySubjects).toHaveBeenCalledWith({
        sourceLevelId: "level-2",
        targetLevelId: "level-1",
        subjectIds: ["subject-10"],
      });
      expect(await within(dialog).findByText("Copied")).toBeInTheDocument();
    });

    it("renders a mixed success/failure outcome list after copying", async () => {
      mockSubjectsByLevel();
      vi.mocked(subjectsApi.copySubjects).mockResolvedValue({
        outcomes: [
          { sourceSubjectId: "subject-10", createdSubjectId: "subject-20", success: true },
          {
            sourceSubjectId: "subject-11",
            success: false,
            message: "A subject named 'Chemistry' already exists for this level.",
          },
        ],
      });
      const user = userEvent.setup();

      renderAsSchoolAdmin();
      await screen.findByText(/No subjects yet/);

      await user.click(screen.getByRole("button", { name: "Copy from class…" }));
      const dialog = await screen.findByRole("dialog", { name: "Copy subjects to Primary" });

      await user.selectOptions(within(dialog).getByLabelText("Copy from class"), "Secondary");
      await within(dialog).findByText("Physics");
      await user.click(within(dialog).getByRole("button", { name: "Copy" }));

      expect(await within(dialog).findByText("Copied")).toBeInTheDocument();
      expect(
        within(dialog).getByText("A subject named 'Chemistry' already exists for this level."),
      ).toBeInTheDocument();

      await user.click(within(dialog).getByRole("button", { name: "Done" }));
      // A successful row triggers a reload of the target level's own list.
      expect(subjectsApi.listSubjects).toHaveBeenCalledWith("level-1");
    });

    it("hides the copy action when only one level exists", async () => {
      vi.mocked(levelsApi.listLevels).mockResolvedValue([PRIMARY_LEVEL]);
      mockSubjects([]);

      renderAsSchoolAdmin();
      await screen.findByText(/No subjects yet/);

      expect(screen.getByRole("button", { name: "Copy from class…" })).toBeDisabled();
    });
  });
});
