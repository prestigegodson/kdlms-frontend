import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "@/api/client";
import { listMySubjects, type TeacherSubjectAssignmentView } from "@/api/me";
import {
  createSubjectGroup,
  deleteSubjectGroup,
  listSubjectGroups,
  renameSubjectGroup,
  type SubjectGroupView,
} from "@/api/subjectGroups";
import {
  activateSubject,
  bulkDeleteSubjects,
  createSubject,
  deactivateSubject,
  deleteSubject,
  listSubjects,
  type SubjectAssessmentPeriods,
  type SubjectBulkDeleteResult,
  type SubjectView,
  updateSubject,
} from "@/api/subjects";
import { can } from "@/auth/permissions";
import { BookOpen, ClipboardCheck, ListChecks, MonitorPlay, NotebookPen, Plus } from "lucide-react";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResultDialog } from "@/components/ui/ResultDialog";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { StickySubHeader } from "@/components/ui/StickySubHeader";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/Table";
import { CopySubjectsModal } from "@/features/academics/components/CopySubjectsModal";
import { LevelSelect } from "@/features/academics/components/LevelSelect";
import { isEarlyYearsLevel, type SubjectTerms, subjectTerms } from "@/features/academics/subjectTerminology";
import { ALL_TERM_NUMBERS, termNumbersLabel } from "@/features/academics/subjectTerms";
import { LevelHeadViewSwitch } from "@/features/levelHeads/LevelHeadViewSwitch";
import { useHeadedLevels, useIsLevelHead } from "@/features/levelHeads/useLevelHead";
import { useAcademicContextStore } from "@/stores/academicContextStore";
import { useAuthStore } from "@/stores/authStore";
import { useFeatureStore } from "@/stores/featureStore";
import { useLevelStore } from "@/stores/levelStore";
import { useTeacherScopeStore } from "@/stores/teacherScopeStore";

type ListState =
  | { kind: "loading" }
  | { kind: "loaded"; subjects: SubjectView[] }
  | { kind: "error"; message: string };

/**
 * Subject management per level for the caller's own school, sectioned by the
 * school's subject groups (alphabetical, ungrouped subjects trailing) -
 * previewing how a result sheet will later section subjects. A TEACHER
 * never sees this admin catalogue (GET /api/v1/subjects is admin-only) -
 * they get "My Subjects" instead, scoped to their own assignments. A Head of
 * Level gets both, the catalogue narrowed to the levels they head.
 */
export function SubjectsPage() {
  const role = useAuthStore((state) => state.user?.role);
  const levelHead = useIsLevelHead();

  // A Head of Level both teaches (My subjects) and manages their levels' catalogue.
  if (levelHead) {
    return (
      <LevelHeadViewSwitch
        ariaLabel="Subject views"
        teachingView={<MySubjects />}
        levelsView={<AdminSubjects />}
      />
    );
  }
  if (role === "TEACHER") {
    return <MySubjects />;
  }

  return <AdminSubjects />;
}

type MySubjectsState =
  | { kind: "loading" }
  | { kind: "loaded"; assignments: TeacherSubjectAssignmentView[] }
  | { kind: "error"; message: string };

/**
 * The (class, subject) pairs the calling TEACHER subject-teaches, plus every
 * other subject of a class they class-teach or assist (`subjectTeacher: false`,
 * badged "Class teacher") (GET /api/v1/me/subjects), already scoped server-side to the school's
 * current term. `capabilities` is populated app-wide by SchoolLayout on
 * mount, so `currentTermName` is either already there or arrives a moment
 * later via the store subscription below. Each row carries an `ActionMenu`
 * that deep-links into the teacher's actual work for that subject -
 * SubjectsPage was previously a dead end.
 */
function MySubjects() {
  const navigate = useNavigate();
  const role = useAuthStore((state) => state.user?.role);
  const [state, setState] = useState<MySubjectsState>({ kind: "loading" });
  const capabilities = useTeacherScopeStore((state) => state.capabilities);
  const lessonNotesEntitled = useFeatureStore((state) => state.lessonNotes);
  const takeHomeQuizEntitled = useFeatureStore((state) => state.takeHomeQuiz);
  const onDemandLearningEntitled = useFeatureStore((state) => state.onDemandLearning);
  const currentTermId = useAcademicContextStore((state) => state.currentTermId);
  // "" means all. Class = level, classroom = class, matching the table's column headers.
  const [levelFilter, setLevelFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [subjectQuery, setSubjectQuery] = useState("");

  useEffect(() => {
    listMySubjects()
      .then((assignments) =>
        setState({
          kind: "loaded",
          assignments: [...assignments].sort(
            (a, b) => a.subjectName.localeCompare(b.subjectName) || a.className.localeCompare(b.className),
          ),
        }),
      )
      .catch((error: unknown) =>
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load your subjects",
        }),
      );
  }, []);

  /**
   * Items are omitted (never disabled) when the school's package doesn't
   * include the feature, or the account can't perform the action - the
   * `resourceActions()` shape from LearningResourcesPage.tsx. Icons mirror
   * the sidebar's icon for the same destination, so the menu reads as
   * "jump to that nav item, pre-filtered". `termId` never travels on a list
   * link - ClassTermPicker/SubjectTermPicker resolve the current term
   * themselves the moment they load - only the "New quiz" *editor* link
   * needs a real one, from academicContextStore.
   */
  function subjectActions(assignment: TeacherSubjectAssignmentView): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];

    if (can.recordAssessments(role)) {
      items.push({
        label: "Record assessment",
        icon: ClipboardCheck,
        onSelect: () =>
          navigate(`/school/assessments?classId=${assignment.classId}&subjectId=${assignment.subjectId}`),
      });
    }
    if (can.viewLessonNotes(role, lessonNotesEntitled)) {
      items.push({
        label: "Lesson notes",
        icon: NotebookPen,
        onSelect: () => navigate(`/school/lesson-notes?subjectId=${assignment.subjectId}`),
      });
    }
    if (can.viewTakeHomeQuizzes(role, takeHomeQuizEntitled)) {
      items.push({
        label: "CBT/Quizzes",
        icon: ListChecks,
        separated: true,
        onSelect: () =>
          navigate(`/school/take-home-quizzes?classId=${assignment.classId}&subjectId=${assignment.subjectId}`),
      });
    }
    if (can.authorTakeHomeQuizzes(role, takeHomeQuizEntitled) && currentTermId) {
      items.push({
        label: "New quiz",
        icon: Plus,
        onSelect: () => {
          const params = new URLSearchParams({
            classId: assignment.classId,
            subjectId: assignment.subjectId,
            termId: currentTermId,
          });
          navigate(`/school/take-home-quizzes/new?${params.toString()}`);
        },
      });
    }
    if (can.viewLearningResources(role, onDemandLearningEntitled)) {
      items.push({
        label: "Learning resources",
        icon: MonitorPlay,
        separated: true,
        onSelect: () =>
          navigate(`/school/learning-resources?classId=${assignment.classId}&subjectId=${assignment.subjectId}`),
      });
    }

    return items;
  }

  const assignments = state.kind === "loaded" ? state.assignments : [];
  const levelOptions = uniqueOptions(
    assignments.flatMap((assignment) =>
      assignment.levelId ? [{ id: assignment.levelId, name: assignment.levelName ?? "—" }] : [],
    ),
  );
  const classOptions = uniqueOptions(
    assignments
      .filter((assignment) => !levelFilter || assignment.levelId === levelFilter)
      .map((assignment) => ({ id: assignment.classId, name: assignment.className })),
  );
  const normalizedQuery = subjectQuery.trim().toLowerCase();
  const filtered = assignments.filter(
    (assignment) =>
      (!levelFilter || assignment.levelId === levelFilter) &&
      (!classFilter || assignment.classId === classFilter) &&
      (!normalizedQuery || assignment.subjectName.toLowerCase().includes(normalizedQuery)),
  );

  function changeLevel(nextLevelId: string) {
    setLevelFilter(nextLevelId);
    // "All classes" resets the classroom too; otherwise keep it only if it belongs to the chosen class.
    if (
      !nextLevelId ||
      (classFilter &&
        !assignments.some((assignment) => assignment.classId === classFilter && assignment.levelId === nextLevelId))
    ) {
      setClassFilter("");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My subjects"
        description={
          capabilities?.currentTermName ? `Showing subjects for ${capabilities.currentTermName}.` : undefined
        }
      />
      {capabilities && !capabilities.currentTermName && (
        <Alert variant="warning">
          Your school has not set a current term - showing all your subjects.
        </Alert>
      )}

      {state.kind === "loading" && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading your subjects…
        </div>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.assignments.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="No subjects yet"
          description="You don't subject-teach or class-teach anything yet."
        />
      )}
      {state.kind === "loaded" && state.assignments.length > 0 && (
        <StickySubHeader>
          <FormField
            label="Search"
            htmlFor="my-subjects-search"
            className="min-w-0 flex-1 lg:max-w-xs"
            labelClassName="sr-only lg:not-sr-only"
          >
            <SearchInput
              id="my-subjects-search"
              value={subjectQuery}
              onChange={setSubjectQuery}
              placeholder="Search subject"
            />
          </FormField>
          <FormField
            label="Class"
            htmlFor="my-subjects-level-filter"
            className="min-w-0 flex-1 lg:max-w-xs"
            labelClassName="sr-only lg:not-sr-only"
          >
            <Select
              id="my-subjects-level-filter"
              value={levelFilter}
              onChange={(event) => changeLevel(event.target.value)}
            >
              <option value="">All classes</option>
              {levelOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField
            label="Classroom"
            htmlFor="my-subjects-class-filter"
            className="min-w-0 flex-1 lg:max-w-xs"
            labelClassName="sr-only lg:not-sr-only"
          >
            <Select
              id="my-subjects-class-filter"
              value={classFilter}
              onChange={(event) => setClassFilter(event.target.value)}
            >
              <option value="">All classrooms</option>
              {classOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          </FormField>
        </StickySubHeader>
      )}
      {state.kind === "loaded" && state.assignments.length > 0 && filtered.length === 0 && (
        <EmptyState icon={BookOpen} title="No subjects match these filters" />
      )}
      {filtered.length > 0 && (
        <Card className="p-0">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Subject</TableHeaderCell>
                <TableHeaderCell>Classroom</TableHeaderCell>
                <TableHeaderCell>Class</TableHeaderCell>
                <TableHeaderCell>Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((assignment) => (
                <TableRow key={`${assignment.classId}-${assignment.subjectId}`}>
                  <TableCell label="Subject" className="font-medium text-slate-900">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {assignment.subjectName}
                      {!assignment.subjectTeacher && <Badge variant="neutral">Class teacher</Badge>}
                    </span>
                  </TableCell>
                  <TableCell label="Classroom">{assignment.className}</TableCell>
                  <TableCell label="Class">{assignment.levelName ?? "—"}</TableCell>
                  <TableCell label="Actions">
                    <div className="flex justify-end md:justify-start">
                      <ActionMenu
                        items={subjectActions(assignment)}
                        ariaLabel={`Actions for ${assignment.subjectName} in ${assignment.className}`}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

function AdminSubjects() {
  const role = useAuthStore((state) => state.user?.role);
  const capabilities = useTeacherScopeStore((state) => state.capabilities);
  const canManage = can.manageAcademics(role, capabilities);
  const canDelete = can.deleteSubjects(role);

  // A Head of Level's catalogue is their own levels only - the server narrows the same way.
  const levels = useHeadedLevels(useLevelStore((storeState) => storeState.levels));
  const levelsStatus = useLevelStore((storeState) => storeState.status);
  const fetchLevels = useLevelStore((storeState) => storeState.fetchIfNeeded);
  const refreshLevels = useLevelStore((storeState) => storeState.refresh);
  // Derived rather than synced via an effect: nothing chosen yet falls back
  // to the first level once the store has loaded, with no setState-in-effect.
  const [selectedLevelId, setSelectedLevelId] = useState<string | null>(null);
  const levelId = selectedLevelId ?? levels[0]?.id ?? "";
  const selectedLevel = levels.find((level) => level.id === levelId);
  // Early-years levels say "learning area" for a subject and "subject" for a group.
  const terms = subjectTerms(selectedLevel);
  // Only early-years levels group their catalogue (learning areas under subjects);
  // Primary/Secondary subjects are one flat list with no group controls.
  const groupsEnabled = isEarlyYearsLevel(selectedLevel);
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [groups, setGroups] = useState<SubjectGroupView[]>([]);
  // "" means all; UNGROUPED_FILTER means subjects with no group.
  const [selectedGroupFilter, setSelectedGroupFilter] = useState("");
  // "" means all; a period matches only graded subjects assessed in exactly that period.
  const [gradedFilter, setGradedFilter] = useState<"" | SubjectAssessmentPeriods>("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<SubjectView | null>(null);
  const [deleting, setDeleting] = useState<SubjectView | null>(null);
  // Bulk delete is offered for early-years learning areas only, to the same
  // SCHOOL_ADMIN-only audience as the single-row Delete.
  const bulkDeleteEnabled = canDelete && groupsEnabled;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  // Names are captured at confirm time - the reload that follows drops the deleted rows.
  const [bulkDeleteResult, setBulkDeleteResult] = useState<{
    result: SubjectBulkDeleteResult;
    names: Map<string, string>;
  } | null>(null);
  const [managingGroups, setManagingGroups] = useState(false);
  const [copying, setCopying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    fetchLevels();
  }, [fetchLevels]);

  function fetchSubjects() {
    if (!levelId) return;
    listSubjects(levelId)
      .then((page) => setState({ kind: "loaded", subjects: page.content }))
      .catch((error: unknown) =>
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load subjects",
        }),
      );
  }

  function fetchGroups() {
    if (!levelId || !groupsEnabled) return;
    listSubjectGroups(levelId)
      .then(setGroups)
      .catch(() => setGroups([]));
  }

  useEffect(fetchSubjects, [levelId]);
  useEffect(fetchGroups, [levelId, groupsEnabled]);

  function load() {
    setState({ kind: "loading" });
    fetchSubjects();
    fetchGroups();
  }

  async function toggleActive(subject: SubjectView) {
    setActionError(null);
    try {
      if (subject.status === "ACTIVE") {
        await deactivateSubject(subject.id);
      } else {
        await activateSubject(subject.id);
      }
      load();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "That action failed");
    }
  }

  const subjects = state.kind === "loaded" ? state.subjects : [];
  const hasUngrouped = subjects.some((subject) => !subject.subjectGroupId);
  // Only offered when the level actually has groups to filter by.
  const showGroupFilter = groupsEnabled && groups.length > 0 && subjects.length > 0;
  // Derived rather than reset via an effect: a stale choice (another level's
  // group, a deleted group) falls back to all.
  const groupFilter =
    showGroupFilter &&
    ((selectedGroupFilter === UNGROUPED_FILTER && hasUngrouped) ||
      groups.some((group) => group.id === selectedGroupFilter))
      ? selectedGroupFilter
      : "";
  const visibleSubjects = subjects.filter(
    (subject) =>
      (!groupFilter ||
        (groupFilter === UNGROUPED_FILTER ? !subject.subjectGroupId : subject.subjectGroupId === groupFilter)) &&
      (!gradedFilter || (subject.graded && subject.assessmentPeriods === gradedFilter)),
  );
  // Derived rather than pruned via an effect: a selection hidden by a filter
  // (or gone after a reload) is never acted on.
  const selectedSubjects = bulkDeleteEnabled ? visibleSubjects.filter((subject) => selectedIds.has(subject.id)) : [];

  function toggleSelected(subjectId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(subjectId)) next.delete(subjectId);
      else next.add(subjectId);
      return next;
    });
  }

  function toggleSection(sectionSubjects: SubjectView[], select: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const subject of sectionSubjects) {
        if (select) next.add(subject.id);
        else next.delete(subject.id);
      }
      return next;
    });
  }

  const sections: SubjectSection[] = groupsEnabled
    ? sectionByGroup(visibleSubjects, terms.ungrouped)
    : [{ label: "", subjects: visibleSubjects }];

  return (
    <div className="space-y-6">
      <PageHeader
        title={terms.Items}
        description={
          groupsEnabled
            ? `The ${terms.item} catalogue for each class, sectioned by ${terms.group}.`
            : `The ${terms.item} catalogue for each class.`
        }
        actions={
          canManage && (
            <>
              {groupsEnabled && (
                <Button variant="secondary" onClick={() => setManagingGroups(true)} disabled={!levelId}>
                  Manage {terms.groups}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setCopying(true)} disabled={!levelId || levels.length < 2}>
                Copy from class…
              </Button>
              <Button onClick={() => setCreateOpen(true)} disabled={!levelId}>
                Add {terms.item}
              </Button>
            </>
          )
        }
      />

      {levelsStatus !== "loaded" && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading classes…
        </div>
      )}
      {levelsStatus === "loaded" && levels.length > 0 && (
        <StickySubHeader>
          <FormField
            label="Class"
            htmlFor="subject-level-filter"
            className="min-w-0 flex-1 lg:max-w-xs"
            labelClassName="sr-only lg:not-sr-only"
          >
            <LevelSelect
              id="subject-level-filter"
              levels={levels}
              value={levelId}
              onChange={(nextLevelId) => {
                setSelectedLevelId(nextLevelId);
                setSelectedGroupFilter("");
                setSelectedIds(new Set());
              }}
            />
          </FormField>
          {showGroupFilter && (
            <FormField
              label={terms.Group}
              htmlFor="subject-group-filter"
              className="min-w-0 flex-1 lg:max-w-xs"
              labelClassName="sr-only lg:not-sr-only"
            >
              <Select
                id="subject-group-filter"
                value={groupFilter}
                onChange={(event) => setSelectedGroupFilter(event.target.value)}
              >
                <option value="">All {terms.groups}</option>
                {[...groups]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                {hasUngrouped && <option value={UNGROUPED_FILTER}>{terms.ungrouped}</option>}
              </Select>
            </FormField>
          )}
          {subjects.length > 0 && (
            <FormField
              label="Graded in"
              htmlFor="subject-graded-filter"
              className="min-w-0 flex-1 lg:max-w-xs"
              labelClassName="sr-only lg:not-sr-only"
            >
              <Select
                id="subject-graded-filter"
                value={gradedFilter}
                onChange={(event) => setGradedFilter(event.target.value as "" | SubjectAssessmentPeriods)}
              >
                <option value="">All</option>
                {(Object.keys(GRADED_FILTER_LABELS) as SubjectAssessmentPeriods[]).map((periods) => (
                  <option key={periods} value={periods}>
                    {GRADED_FILTER_LABELS[periods]}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
        </StickySubHeader>
      )}

      {actionError && <Alert variant="error">{actionError}</Alert>}

      {state.kind === "loading" && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading {terms.items}…
        </div>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.subjects.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title={`No ${terms.items} yet`}
          description={`Add a ${terms.item} for this class to get started.`}
        />
      )}
      {state.kind === "loaded" && state.subjects.length > 0 && visibleSubjects.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title={gradedFilter ? `No ${terms.items} match these filters` : `No ${terms.items} in this ${terms.group}`}
        />
      )}
      {selectedSubjects.length > 0 && (
        <div
          role="toolbar"
          aria-label={`Selected ${terms.items}`}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2"
        >
          <span className="text-sm font-medium text-slate-700">{selectedSubjects.length} selected</span>
          <Button size="sm" variant="danger" onClick={() => setBulkDeleting(true)}>
            Delete selected
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
            Clear
          </Button>
        </div>
      )}

      {visibleSubjects.length > 0 && (
        <div className="space-y-6">
          {sections.map((section) => {
            const sectionAllSelected = section.subjects.every((subject) => selectedIds.has(subject.id));
            const sectionLabel = section.label || terms.Items;
            return (
              <Card key={section.label} className="p-0">
                {section.label && (
                  <div className="border-b border-slate-100 px-4 py-2 text-sm font-medium text-slate-700">
                    {section.label}
                  </div>
                )}
                <Table>
                  <TableHead>
                    <TableRow>
                      {bulkDeleteEnabled && (
                        <TableHeaderCell className="w-10">
                          <Checkbox
                            aria-label={`Select all in ${sectionLabel}`}
                            checked={sectionAllSelected}
                            onChange={() => toggleSection(section.subjects, !sectionAllSelected)}
                          />
                        </TableHeaderCell>
                      )}
                      <TableHeaderCell>Name</TableHeaderCell>
                      <TableHeaderCell>Code</TableHeaderCell>
                      <TableHeaderCell>Terms</TableHeaderCell>
                      <TableHeaderCell>Selective</TableHeaderCell>
                      <TableHeaderCell>Graded</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      {canManage && <TableHeaderCell>Actions</TableHeaderCell>}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {section.subjects.map((subject) => (
                      <TableRow key={subject.id}>
                        {bulkDeleteEnabled && (
                          <TableCell label="Select">
                            <Checkbox
                              aria-label={`Select ${subject.name}`}
                              checked={selectedIds.has(subject.id)}
                              onChange={() => toggleSelected(subject.id)}
                            />
                          </TableCell>
                        )}
                        <TableCell label="Name" className="font-medium text-slate-900">
                          {subject.name}
                        </TableCell>
                        <TableCell label="Code">{subject.code ?? "—"}</TableCell>
                        <TableCell label="Terms">
                          <Badge variant="neutral">{termNumbersLabel(subject.termNumbers)}</Badge>
                        </TableCell>
                        <TableCell label="Selective">
                          {subject.selective ? <Badge variant="neutral">Selective</Badge> : "—"}
                        </TableCell>
                        <TableCell label="Graded">
                          {!subject.graded ? (
                            <Badge variant="neutral">Non-graded</Badge>
                          ) : subject.assessmentPeriods !== "BOTH" ? (
                            <Badge variant="neutral">{ASSESSMENT_PERIOD_LABELS[subject.assessmentPeriods]}</Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell label="Status">
                          <Badge variant={subject.status === "ACTIVE" ? "success" : "neutral"}>
                            {subject.status}
                          </Badge>
                        </TableCell>
                        {canManage && (
                          <TableCell label="Actions">
                            <div className="flex gap-3">
                              <button
                                type="button"
                                className="text-brand-500 hover:text-brand-600"
                                onClick={() => setEditing(subject)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="text-slate-500 hover:text-slate-700"
                                onClick={() => toggleActive(subject)}
                              >
                                {subject.status === "ACTIVE" ? "Deactivate" : "Activate"}
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  className="text-red-600 hover:text-red-700"
                                  onClick={() => setDeleting(subject)}
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            );
          })}
        </div>
      )}

      {createOpen && levelId && (
        <SubjectFormModal
          title={`Add ${terms.item}`}
          terms={terms}
          groups={groupsEnabled ? groups : null}
          onClose={() => setCreateOpen(false)}
          onSubmit={async (values) => {
            await createSubject({
              levelId,
              name: values.name,
              code: values.code,
              subjectGroupId: values.subjectGroupId,
              termNumbers: values.termNumbers,
              selective: values.selective,
              graded: values.graded,
              assessmentPeriods: values.assessmentPeriods,
            });
          }}
          onSaved={() => {
            setCreateOpen(false);
            load();
          }}
        />
      )}
      {editing && (
        <SubjectFormModal
          key={editing.id}
          title={`Edit ${terms.item}`}
          terms={terms}
          initial={editing}
          groups={groupsEnabled ? groups : null}
          onClose={() => setEditing(null)}
          onSubmit={async (values) => {
            await updateSubject(editing.id, {
              name: values.name,
              code: values.code,
              subjectGroupId: values.subjectGroupId,
              termNumbers: values.termNumbers,
              selective: values.selective,
              graded: values.graded,
              assessmentPeriods: values.assessmentPeriods,
            });
          }}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      {managingGroups && groupsEnabled && (
        <SubjectGroupsModal
          levelId={levelId}
          terms={terms}
          groups={groups}
          onClose={() => setManagingGroups(false)}
          onChanged={load}
        />
      )}
      {copying && levelId && (
        <CopySubjectsModal
          targetLevelId={levelId}
          targetLevelName={selectedLevel?.displayName ?? "this class"}
          terms={terms}
          levels={levels}
          onClose={() => setCopying(false)}
          onCopied={() => {
            load();
            refreshLevels();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete this ${terms.item}?`}
          message={
            <>
              <strong>{deleting.name}</strong> will be removed, along with any teacher assigned to it in a classroom.
              This can't be undone.
            </>
          }
          confirmLabel="Delete"
          variant="danger"
          onConfirm={async () => {
            await deleteSubject(deleting.id);
            setDeleting(null);
            load();
          }}
          onClose={() => setDeleting(null)}
        />
      )}
      {bulkDeleting && selectedSubjects.length > 0 && (
        <ConfirmDialog
          title={`Delete ${selectedSubjects.length} ${selectedSubjects.length === 1 ? terms.item : terms.items}?`}
          message={
            <>
              <ul className="mb-2 max-h-48 list-disc overflow-y-auto pl-5">
                {selectedSubjects.map((subject) => (
                  <li key={subject.id}>
                    <strong>{subject.name}</strong>
                  </li>
                ))}
              </ul>
              These will be removed, along with any teacher assigned to them in a classroom. Any that already have
              recorded assessments or learning content will be kept. This can't be undone.
            </>
          }
          confirmLabel="Delete"
          variant="danger"
          onConfirm={async () => {
            const names = new Map(selectedSubjects.map((subject) => [subject.id, subject.name]));
            const result = await bulkDeleteSubjects(selectedSubjects.map((subject) => subject.id));
            setBulkDeleting(false);
            setSelectedIds(new Set());
            setBulkDeleteResult({ result, names });
            load();
          }}
          onClose={() => setBulkDeleting(false)}
        />
      )}
      {bulkDeleteResult && (
        <BulkDeleteResultDialog
          result={bulkDeleteResult.result}
          names={bulkDeleteResult.names}
          terms={terms}
          onClose={() => setBulkDeleteResult(null)}
        />
      )}
    </div>
  );
}

function BulkDeleteResultDialog({
  result,
  names,
  terms,
  onClose,
}: {
  result: SubjectBulkDeleteResult;
  names: Map<string, string>;
  terms: SubjectTerms;
  onClose: () => void;
}) {
  const failures = result.outcomes.filter((outcome) => !outcome.success);
  const deleted = result.outcomes.length - failures.length;
  return (
    <ResultDialog
      variant={failures.length === 0 ? "success" : "error"}
      title={failures.length === 0 ? `${terms.Items} deleted` : `Some ${terms.items} weren't deleted`}
      message={
        <>
          <p>
            Deleted {deleted} of {result.outcomes.length}.
          </p>
          {failures.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {failures.map((outcome) => (
                <li key={outcome.subjectId}>
                  <strong>{names.get(outcome.subjectId) ?? `Unknown ${terms.item}`}</strong>: {outcome.message}
                </li>
              ))}
            </ul>
          )}
        </>
      }
      onClose={onClose}
    />
  );
}

interface FilterOption {
  id: string;
  name: string;
}

/** Deduped by id, sorted by name. */
function uniqueOptions(options: FilterOption[]): FilterOption[] {
  const byId = new Map(options.map((option) => [option.id, option]));
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The group filter's value for subjects that belong to no group. */
const UNGROUPED_FILTER = "__ungrouped__";

interface SubjectSection {
  label: string;
  subjects: SubjectView[];
}

/** Alphabetical by group name, with any ungrouped subjects trailing under `ungroupedLabel`. */
function sectionByGroup(subjects: SubjectView[], ungroupedLabel: string): SubjectSection[] {
  const byGroupName = new Map<string, SubjectView[]>();
  const ungrouped: SubjectView[] = [];

  for (const subject of subjects) {
    if (subject.subjectGroupId && subject.subjectGroupName) {
      const bucket = byGroupName.get(subject.subjectGroupName) ?? [];
      bucket.push(subject);
      byGroupName.set(subject.subjectGroupName, bucket);
    } else {
      ungrouped.push(subject);
    }
  }

  const sections = [...byGroupName.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, groupSubjects]) => ({ label, subjects: groupSubjects }));

  if (ungrouped.length > 0) {
    sections.push({ label: ungroupedLabel, subjects: ungrouped });
  }

  return sections;
}

interface SubjectFormValues {
  name: string;
  code?: string;
  subjectGroupId?: string;
  termNumbers?: number[];
  selective?: boolean;
  graded?: boolean;
  assessmentPeriods?: SubjectAssessmentPeriods;
}

const ASSESSMENT_PERIOD_LABELS: Record<SubjectAssessmentPeriods, string> = {
  BOTH: "Midterm and exam",
  MIDTERM_ONLY: "Midterm only",
  EXAM_ONLY: "Exam only",
};

/** The "Graded in" filter's options, in menu order. */
const GRADED_FILTER_LABELS: Record<SubjectAssessmentPeriods, string> = {
  MIDTERM_ONLY: "Midterm only",
  EXAM_ONLY: "Exam only",
  BOTH: "Midterm and exam",
};

interface SubjectFormModalProps {
  title: string;
  terms: SubjectTerms;
  initial?: SubjectFormValues;
  /** `null` hides the group picker (levels that don't group their subjects). */
  groups: SubjectGroupView[] | null;
  onClose: () => void;
  onSubmit: (values: SubjectFormValues) => Promise<void>;
  onSaved: () => void;
}

function SubjectFormModal({ title, terms, initial, groups, onClose, onSubmit, onSaved }: SubjectFormModalProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [subjectGroupId, setSubjectGroupId] = useState(initial?.subjectGroupId ?? "");
  const [termNumbers, setTermNumbers] = useState<number[]>(initial?.termNumbers ?? ALL_TERM_NUMBERS);
  const [selective, setSelective] = useState(initial?.selective ?? false);
  const [graded, setGraded] = useState(initial?.graded ?? true);
  const [assessmentPeriods, setAssessmentPeriods] = useState<SubjectAssessmentPeriods>(
    initial?.assessmentPeriods ?? "BOTH",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleTerm(termNumber: number) {
    setTermNumbers((current) =>
      current.includes(termNumber)
        ? current.filter((value) => value !== termNumber)
        : [...current, termNumber].sort((a, b) => a - b),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (termNumbers.length === 0) {
      setError("Select at least one term.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        name,
        code: code || undefined,
        subjectGroupId: subjectGroupId || undefined,
        termNumbers,
        selective,
        graded,
        assessmentPeriods,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to save ${terms.item}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={title}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="Name" htmlFor="subject-name">
          <Input id="subject-name" required value={name} onChange={(event) => setName(event.target.value)} />
        </FormField>
        <FormField label="Code" htmlFor="subject-code">
          <Input id="subject-code" value={code} onChange={(event) => setCode(event.target.value)} />
        </FormField>
        {groups && (
          <FormField label={terms.Group} htmlFor="subject-group">
            <Select
              id="subject-group"
              value={subjectGroupId}
              onChange={(event) => setSubjectGroupId(event.target.value)}
            >
              <option value="">— None —</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </Select>
          </FormField>
        )}
        <FormField label="Terms" htmlFor="subject-term-1">
          <div className="flex gap-4">
            {ALL_TERM_NUMBERS.map((termNumber) => (
              <label key={termNumber} className="flex items-center gap-2 text-sm text-slate-700">
                <Checkbox
                  id={`subject-term-${termNumber}`}
                  checked={termNumbers.includes(termNumber)}
                  onChange={() => toggleTerm(termNumber)}
                />
                Term {termNumber}
              </label>
            ))}
          </div>
        </FormField>
        <FormField label="Enrollment" htmlFor="subject-selective">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <Checkbox id="subject-selective" checked={selective} onChange={() => setSelective((value) => !value)} />
            Selective - only registered pupils take it
          </label>
          <p className="mt-1 text-xs text-slate-500">
            Leave unchecked for a mandatory {terms.item} every pupil at this class takes. Once any score or rating has
            been recorded, this can no longer be changed.
          </p>
        </FormField>
        <FormField label="Assessment" htmlFor="subject-non-graded">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <Checkbox id="subject-non-graded" checked={!graded} onChange={() => setGraded((value) => !value)} />
            Non-graded - not assessed and left off result reports
          </label>
          <p className="mt-1 text-xs text-slate-500">
            Teachers won't see it on the Assessments page, and it won't appear on broadsheets or report cards. Any
            scores already recorded are kept and reappear if you make it graded again.
          </p>
        </FormField>
        {graded && (
          <FormField label="Assessed in" htmlFor="subject-assessment-periods">
            <Select
              id="subject-assessment-periods"
              value={assessmentPeriods}
              onChange={(event) => setAssessmentPeriods(event.target.value as SubjectAssessmentPeriods)}
            >
              {(Object.keys(ASSESSMENT_PERIOD_LABELS) as SubjectAssessmentPeriods[]).map((periods) => (
                <option key={periods} value={periods}>
                  {ASSESSMENT_PERIOD_LABELS[periods]}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-slate-500">
              A midterm-only {terms.item} has no exam column and is left off end-of-term reports; an exam-only one has
              no midterm column and is left off mid-term reports. A period can't be removed once marks are recorded
              for it.
            </p>
          </FormField>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface SubjectGroupsModalProps {
  levelId: string;
  terms: SubjectTerms;
  groups: SubjectGroupView[];
  onClose: () => void;
  onChanged: () => void;
}

/**
 * Create, rename, and delete subject groups for the currently selected
 * level. Rename/delete happen inline in the list rather than in a further
 * nested dialog, matching this app's Modal (no portal, not designed to
 * stack).
 */
function SubjectGroupsModal({ levelId, terms, groups, onClose, onChanged }: SubjectGroupsModalProps) {
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await createSubjectGroup({ levelId, name: newName });
      setNewName("");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to create ${terms.groupFull}`);
    } finally {
      setCreating(false);
    }
  }

  function startRename(group: SubjectGroupView) {
    setEditingId(group.id);
    setEditingName(group.name);
    setConfirmingDeleteId(null);
  }

  async function saveRename(groupId: string) {
    setBusyId(groupId);
    setError(null);
    try {
      await renameSubjectGroup(groupId, { name: editingName });
      setEditingId(null);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to rename ${terms.groupFull}`);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete(groupId: string) {
    setBusyId(groupId);
    setError(null);
    try {
      await deleteSubjectGroup(groupId);
      setConfirmingDeleteId(null);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to delete ${terms.groupFull}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Manage ${terms.groupsFull}`}>
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        {groups.length === 0 && <p className="text-sm text-slate-500">No {terms.groups} yet for this class.</p>}
        {groups.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-control border border-slate-200">
            {groups.map((group) => (
              <li key={group.id} className="px-3 py-2 text-sm">
                {editingId === group.id ? (
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label={`Rename ${group.name}`}
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                    />
                    <button
                      type="button"
                      className="inline-flex mobile:min-h-11 items-center px-1 text-brand-500 hover:text-brand-600"
                      disabled={busyId === group.id}
                      onClick={() => saveRename(group.id)}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="inline-flex mobile:min-h-11 items-center px-1 text-slate-500 hover:text-slate-700"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : confirmingDeleteId === group.id ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-700">Delete "{group.name}"? {terms.groupDeleteNote}</span>
                    <div className="flex shrink-0 gap-3">
                      <button
                        type="button"
                        className="inline-flex mobile:min-h-11 items-center px-1 text-red-600 hover:text-red-700"
                        disabled={busyId === group.id}
                        onClick={() => confirmDelete(group.id)}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="inline-flex mobile:min-h-11 items-center px-1 text-slate-500 hover:text-slate-700"
                        onClick={() => setConfirmingDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-900">{group.name}</span>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        className="inline-flex mobile:min-h-11 items-center px-1 text-brand-500 hover:text-brand-600"
                        onClick={() => startRename(group)}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        className="inline-flex mobile:min-h-11 items-center px-1 text-red-600 hover:text-red-700"
                        onClick={() => {
                          setConfirmingDeleteId(group.id);
                          setEditingId(null);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <form className="flex flex-wrap items-end gap-2" onSubmit={handleCreate}>
          <FormField label={`New ${terms.group} name`} htmlFor="new-subject-group-name" className="flex-1">
            <Input
              id="new-subject-group-name"
              required
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
            />
          </FormField>
          <Button type="submit" disabled={creating}>
            Add
          </Button>
        </form>

        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
