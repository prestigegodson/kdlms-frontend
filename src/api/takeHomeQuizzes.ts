import { ApiError, apiFetch, apiFetchBlob, apiUpload } from "@/api/client";
import type { QuizThemeStyle } from "@/api/quizThemes";
import type { Page } from "@/api/types";
import type { SubjectTarget } from "@/features/academics/subjectTarget";

export type QuizType = "MIDTERM" | "NORMAL";
export type QuestionType =
  | "SINGLE_CHOICE"
  | "MULTI_CHOICE"
  | "FILL_IN_THE_GAP"
  | "SEQUENCE"
  | "CATEGORIZE"
  | "MATCHING"
  | "DIAGRAM_LABEL"
  | "HOTSPOT"
  // Mock exams only.
  | "MULTI_GAP"
  | "PICK_FROM_GROUPS"
  | "IMAGE_GAP"
  | "PLOT_POINTS";

/** Mirrors backend `takehomequiz.domain.interaction.ScoringMode` - only an interactive question scores partially. */
export type ScoringMode = "PARTIAL" | "ALL_OR_NOTHING";

/**
 * An interactive question's authored config, answer included (interaction-quiz.md §5). Each type's
 * own shape lives in `features/takeHomeQuizzes/interactions/types.ts`; here it is opaque, keyed by
 * the question's `questionType`.
 */
export type InteractionConfig = object;

/** A student's answer to an interactive question - the type's own response shape. */
export type InteractionResponse = object;

/** Mirrors backend `PartFeedback` - one scored part (a pair, an item...), frozen at submit. */
export interface PartFeedback {
  partId: string;
  correct: boolean;
  expectedRef: string | null;
  givenRef: string | null;
}
export type TakeHomeQuizStatus = "DRAFT" | "PUBLISHED" | "RESULTS_PUBLISHED" | "ARCHIVED";
export type TakeHomeQuizAvailability = "SCHEDULED" | "OPEN" | "CLOSED";

/** Mirrors backend takehomequiz.application.port.in.SharedClassView - one class a school quiz reaches. */
export interface SharedClassView {
  classId: string;
  className: string;
}

/** Mirrors backend takehomequiz.application.port.in.EligibleStudentView - one student a school quiz may be narrowed to. */
export interface EligibleStudentView {
  studentId: string;
  fullName: string;
  admissionNumber: string | null;
  classId: string;
  className: string;
  /** Takes the quiz signed in to the student portal - no link or guardian email. */
  portalLogin: boolean;
}

/** Mirrors backend takehomequiz.application.port.in.TakeHomeQuizSummaryView - one row of the paginated list. */
export interface TakeHomeQuizSummaryView {
  id: string;
  title: string;
  /** The subject's name, or - for a subject-group quiz - the group's. */
  subjectName: string;
  className: string;
  quizType: QuizType;
  status: TakeHomeQuizStatus;
  availability: TakeHomeQuizAvailability | null;
  questionCount: number;
  totalPoints: number;
  opensAt: string;
  closesAt: string;
  updatedAt: string;
  /** Set (instead of a subject) on a quiz that targets a subject group. */
  subjectGroupId: string | null;
  /** Every class the quiz reaches, its home class (`className`) included - more than one for a quiz shared across arms. */
  classes: SharedClassView[];
  /** False when the caller only reads it - e.g. a teacher of another arm the quiz is shared with. */
  writable: boolean;
  /** How many chosen students a selective-audience quiz names - 0 when it reaches its whole classes. */
  chosenStudentCount: number;
}

/** Mirrors backend takehomequiz.application.port.in.TakeHomeQuizView.OptionView. */
export interface TakeHomeQuizOptionView {
  id: string;
  position: number;
  /** Sanitized HTML - see backend `takehomequiz.domain.QuizRichText`. Render with `RichContent`, never as plain text. */
  label: string;
  correct: boolean;
}

/** Mirrors backend takehomequiz.application.port.in.TakeHomeQuizView.AnswerKeyView. */
export interface TakeHomeQuizAnswerKeyView {
  id: string;
  position: number;
  expectedAnswer: string;
}

/** Mirrors backend takehomequiz.domain.StimulusKind (Phase 20L). */
export type StimulusKind = "PASSAGE" | "INSTRUCTION";

/**
 * Mirrors backend takehomequiz.application.port.in.TakeHomeQuizView.StimulusView - a shared reading
 * passage or group instruction several questions link to by `stimulusId` (Phase 20L).
 */
export interface TakeHomeQuizStimulusView {
  id: string;
  position: number;
  kind: StimulusKind;
  title: string | null;
  /** Sanitized HTML in the prompt vocabulary, images included. Render with `RichContent`. */
  body: string;
  /** Letter each paragraph A, B, C... at display time - passage-only. */
  paragraphLabels: boolean;
}

/** Mirrors backend takehomequiz.application.port.in.TakeHomeQuizView.QuestionView. */
export interface TakeHomeQuizQuestionView {
  id: string;
  position: number;
  questionType: QuestionType;
  /** Sanitized HTML authored via `RichTextField` - see backend `takehomequiz.domain.QuizRichText`. Render with `RichContent`, never as plain text. */
  prompt: string;
  points: number;
  options: TakeHomeQuizOptionView[];
  answerKeys: TakeHomeQuizAnswerKeyView[];
  /** Staff-only topic tags - lower-cased, at most 5 of 40 characters each, alphabetical. */
  tags: string[];
  /** An interactive question's config, answer included; absent for the original three types. */
  interaction?: InteractionConfig | null;
  scoring?: ScoringMode | null;
  /** The passage this question belongs to - null for a standalone question. */
  stimulusId?: string | null;
}

/**
 * Mirrors backend takehomequiz.application.port.in.TakeHomeQuizView.ActionsView -
 * server-derived from the quiz's status and whether a submission exists, so
 * the frontend never re-derives it (the `LessonNoteView.ActionsView` precedent).
 * `canPublish` (Phase 20C) is true for a `DRAFT` or already-`PUBLISHED` quiz -
 * an idempotent republish tops up late joiners' links. `canPublishResults`/
 * `canUnpublishResults` (Phase 20F) mirror the backend's own `publishResults`/
 * `unpublishResults` transition guards the same way. `canShare` (V147) is whether the caller may
 * send a published copy to another class - an admin or the home class's class teacher; always
 * false for a creator's class quiz. `canCorrectAnswers` is whether the answer key may still be
 * corrected once a submission has locked the questions - a writable, non-draft, non-archived quiz
 * with a submission.
 */
export interface TakeHomeQuizActionsView {
  canEditMetadata: boolean;
  canEditQuestions: boolean;
  canDelete: boolean;
  canPublish: boolean;
  canPublishResults: boolean;
  canUnpublishResults: boolean;
  canShare: boolean;
  canCorrectAnswers: boolean;
}

/** Mirrors backend takehomequiz.application.port.in.TakeHomeQuizView - the full staff detail. */
export interface TakeHomeQuizView {
  id: string;
  classId: string;
  className: string;
  /** Null on a subject-group quiz, which carries `subjectGroupId` instead; `subjectName` is then the group's. */
  subjectId: string | null;
  subjectName: string;
  termId: string;
  title: string;
  instructions: string | null;
  quizType: QuizType;
  status: TakeHomeQuizStatus;
  timed: boolean;
  durationMinutes: number | null;
  opensAt: string;
  closesAt: string;
  /** Off by default - see backend `TakeHomeQuiz`'s Javadoc. Never frozen once a submission exists, unlike most of this view's other fields. */
  revealResultsOnSubmit: boolean;
  /** Each attempt sees its questions in its own seeded order - off by default, frozen once a submission exists. */
  shuffleQuestions: boolean;
  /** Each attempt sees a choice question's options in its own seeded order - off by default, frozen once a submission exists. */
  shuffleChoices: boolean;
  /** A timed quiz's clock pauses while the student is away - off by default; only attempts started afterwards pick up a change. */
  pauseTimerOnLeave: boolean;
  totalPoints: number;
  questions: TakeHomeQuizQuestionView[];
  actions: TakeHomeQuizActionsView;
  updatedAt: string;
  subjectGroupId: string | null;
  /** False for a subject teacher reading a group quiz of one of their subjects, or a teacher of another arm it is shared with - every action flag is then false too. */
  writable: boolean;
  /** Every class the quiz reaches, its home `classId` included. */
  classes: SharedClassView[];
  /** A saved theme of the school's, or a built-in preset - never both; both null = the plain look. */
  themeId: string | null;
  themePreset: string | null;
  /** What `themeId`/`themePreset` resolve to. */
  theme: QuizThemeStyle | null;
  /** The chosen students of a selective-audience quiz - empty when it reaches every student of `classes`. */
  students: EligibleStudentView[];
  /** Shared passages and group instructions, in position order - empty when there are none. */
  stimuli: TakeHomeQuizStimulusView[];
}

/** Mirrors backend takehomequiz.application.port.in.PublishReadinessView. */
export interface PublishReadinessView {
  canPublish: boolean;
  blockers: string[];
  totalPoints: number;
  midtermMax: number | null;
  rosterSize: number;
  /** Roster students with a portal login - they take the quiz signed in, with no link or guardian email. */
  portalRosterSize: number;
}

/** Mirrors backend takehomequiz.application.port.in.AuthorableSubjectView. */
export interface AuthorableSubjectView {
  subjectId: string;
  subjectName: string;
  /** The subject's own group - absent (null) when it's ungrouped. */
  subjectGroupId?: string | null;
  subjectGroupName?: string | null;
}

/** Mirrors backend takehomequiz.application.port.in.AuthorableSubjectGroupView. */
export interface AuthorableSubjectGroupView {
  subjectGroupId: string;
  subjectGroupName: string;
}

export interface OptionCommand {
  id: string | null;
  label: string;
  correct: boolean;
}

export interface AnswerKeyCommand {
  id: string | null;
  expectedAnswer: string;
}

/** {@code id} null means a freshly authored question; a non-null id updates that row in place. Position is derived server-side from list order, never sent. */
export interface QuestionCommand {
  id: string | null;
  questionType: QuestionType;
  prompt: string;
  points: number;
  options: OptionCommand[];
  answerKeys: AnswerKeyCommand[];
  /** Topic tags, normalized by the server (trimmed, lower-cased, de-duplicated). Omitted means none. */
  tags?: string[];
  /** An interactive question's config - required for an interactive type, absent otherwise. */
  interaction?: InteractionConfig | null;
  /** Omitted takes the type's default (`PARTIAL` for an interactive type). */
  scoring?: ScoringMode | null;
  /** Index into the same save's `stimuli` - the passage this question belongs to. Omitted/null = standalone. */
  stimulusIndex?: number | null;
}

/** A passage or group instruction in a question-set save. `id` null means a freshly authored one. */
export interface StimulusCommand {
  id: string | null;
  kind: StimulusKind;
  title: string | null;
  body: string;
  paragraphLabels: boolean;
}

/** Exactly one of `subjectId`/`subjectGroupId`; a subject-group quiz must be `NORMAL`. */
export interface CreateTakeHomeQuizRequest {
  classId: string;
  subjectId: string | null;
  subjectGroupId: string | null;
  termId: string;
  title: string;
  instructions: string | null;
  quizType: QuizType;
  timed: boolean;
  durationMinutes: number | null;
  opensAt: string;
  closesAt: string;
  revealResultsOnSubmit: boolean;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  /** A timed quiz only. */
  pauseTimerOnLeave: boolean;
  /** Other arms of `classId`'s level and branch to share a Normal quiz with (`getShareableClasses`); `classId` is always included. */
  classIds?: string[];
  themeId: string | null;
  themePreset: string | null;
  /** Chosen students of those classes (`getEligibleStudents`); omitted or empty reaches every student. */
  studentIds?: string[];
}

export interface UpdateTakeHomeQuizRequest {
  title: string;
  instructions: string | null;
  quizType: QuizType;
  timed: boolean;
  durationMinutes: number | null;
  opensAt: string;
  closesAt: string;
  revealResultsOnSubmit: boolean;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  /** A timed quiz only. */
  pauseTimerOnLeave: boolean;
  /** Omitted leaves the classes the quiz reaches unchanged. Once a submission exists, classes can only be added. */
  classIds?: string[];
  /** A full replace - both null for the plain look. Never frozen by a submission. */
  themeId: string | null;
  themePreset: string | null;
  /** Omitted leaves the audience unchanged; empty reaches every student again. Once a submission exists, students can only be added. */
  studentIds?: string[];
}

/** Mirrors backend takehomequiz.application.port.in.PublishOutcomeView.RowOutcome. */
export interface TakeHomeQuizRowOutcome {
  studentId: string;
  studentName: string;
  success: boolean;
  message: string | null;
}

/** Mirrors backend takehomequiz.application.port.in.PublishOutcomeView. */
export interface PublishOutcomeView {
  tokensMinted: number;
  guardiansNotified: number;
  perStudent: TakeHomeQuizRowOutcome[];
}

/**
 * Mirrors backend takehomequiz.application.port.in.StudentLinkView - `url`/`issuedAt` are null for
 * a roster student with no live link yet. `portalStudent` (Phase 35I.1) is true when this student
 * currently holds an active student-portal login - such a student is never minted a token in the
 * first place, so `url == null && portalStudent` means "takes this quiz in the portal", not "still
 * needs a link".
 */
export interface StudentLinkView {
  studentId: string;
  fullName: string;
  admissionNumber: string;
  url: string | null;
  issuedAt: string | null;
  portalStudent: boolean;
}

/** Mirrors backend PublishTakeHomeQuizUseCase.RevokeSupersededLinksOutcome (Phase 35I.4). */
export interface RevokeSupersededLinksOutcome {
  revoked: number;
  skippedInProgress: number;
}

const BASE = "/api/v1/take-home-quizzes";

/** `target` narrows to one subject (which also takes in its own group's quizzes) or one subject group; omitted means every quiz the caller may see. */
export function listTakeHomeQuizzes(
  classId: string,
  termId: string,
  target?: Partial<SubjectTarget>,
  status?: TakeHomeQuizStatus,
  page = 0,
  size = 20,
): Promise<Page<TakeHomeQuizSummaryView>> {
  const params = new URLSearchParams({ classId, termId, page: String(page), size: String(size) });
  if (target?.subjectId) params.set("subjectId", target.subjectId);
  if (target?.subjectGroupId) params.set("subjectGroupId", target.subjectGroupId);
  if (status) params.set("status", status);
  return apiFetch<Page<TakeHomeQuizSummaryView>>(`${BASE}?${params.toString()}`);
}

export function getTakeHomeQuiz(quizId: string): Promise<TakeHomeQuizView> {
  return apiFetch<TakeHomeQuizView>(`${BASE}/${quizId}`);
}

export function createTakeHomeQuiz(request: CreateTakeHomeQuizRequest): Promise<TakeHomeQuizView> {
  return apiFetch<TakeHomeQuizView>(BASE, { method: "POST", body: JSON.stringify(request) });
}

export function updateTakeHomeQuiz(quizId: string, request: UpdateTakeHomeQuizRequest): Promise<TakeHomeQuizView> {
  return apiFetch<TakeHomeQuizView>(`${BASE}/${quizId}`, { method: "PUT", body: JSON.stringify(request) });
}

export function saveTakeHomeQuizQuestions(
  quizId: string,
  questions: QuestionCommand[],
  stimuli: StimulusCommand[] = [],
): Promise<TakeHomeQuizView> {
  return apiFetch<TakeHomeQuizView>(`${BASE}/${quizId}/questions`, {
    method: "PUT",
    body: JSON.stringify({ questions, stimuli }),
  });
}

/**
 * Mirrors backend takehomequiz.application.port.in.AnswerCorrectionView - what correcting a quiz
 * with submissions did (or, from a preview, would do). `changedQuestions` counts every changed
 * question, wording-only fixes included; `rescoredQuestions` only those whose answer or points
 * changed - zero means no attempt is re-scored. `quiz` is the corrected quiz, absent on a preview;
 * `writeBack` is present only when the gradebook was rewritten.
 */
export interface AnswerCorrectionView<Q> {
  changedQuestions: number;
  rescoredQuestions: number;
  passagesChanged: boolean;
  submittedAttempts: number;
  scoresChanged: number;
  overridesKept: number;
  overridesAboveNewTotal: number;
  previousTotalPoints: number;
  newTotalPoints: number;
  midtermMax?: number | null;
  midtermMaxExceeded: boolean;
  gradebookResync: boolean;
  writeBack?: WriteBackOutcomeView | null;
  quiz?: Q | null;
}

/**
 * What correcting the quiz to `questions`/`stimuli` would do - the current question set with only
 * prompts, option labels, correct options, expected answers, interactive answers and points changed,
 * and the current passages with only their title and text changed. Omitting `stimuli` leaves the
 * passages untouched. Saves nothing.
 */
export function previewTakeHomeQuizAnswerKeyCorrection(
  quizId: string,
  questions: QuestionCommand[],
  stimuli?: StimulusCommand[],
): Promise<AnswerCorrectionView<TakeHomeQuizView>> {
  return apiFetch<AnswerCorrectionView<TakeHomeQuizView>>(`${BASE}/${quizId}/answer-key/preview`, {
    method: "POST",
    body: JSON.stringify({ questions, stimuli }),
  });
}

/**
 * Corrects a quiz with submissions - its wording, answer key and points - re-scoring every
 * submitted attempt when an answer or points changed.
 */
export function correctTakeHomeQuizAnswerKey(
  quizId: string,
  questions: QuestionCommand[],
  stimuli?: StimulusCommand[],
): Promise<AnswerCorrectionView<TakeHomeQuizView>> {
  return apiFetch<AnswerCorrectionView<TakeHomeQuizView>>(`${BASE}/${quizId}/answer-key`, {
    method: "PUT",
    body: JSON.stringify({ questions, stimuli }),
  });
}

export type QuestionTemplateFormat = "xlsx" | "csv";

/** Mirrors backend takehomequiz.domain.QuestionImportException.RowError - `row` is the file's own 1-based row (the header is 1). */
export interface QuestionImportRowError {
  row: number | null;
  column: string | null;
  message: string;
}

/**
 * Parses an uploaded csv/xlsx/xls question file into new, unsaved questions (every id `null`) -
 * the editor appends them and they're saved through {@link saveTakeHomeQuizQuestions} like any
 * other. A rejected file is a 422 whose problem carries `errors` ({@link questionImportErrors}).
 */
export function importTakeHomeQuizQuestions(quizId: string, file: File): Promise<QuestionCommand[]> {
  return apiUpload<{ questions: QuestionCommand[] }>(`${BASE}/${quizId}/questions/import`, file).then(
    (response) => response.questions,
  );
}

/** Mirrors backend takehomequiz.application.port.in.QuestionBankItemView - a bank question, answers included (staff/creator only). */
export interface QuestionBankItemView {
  id: string;
  questionType: QuestionType;
  prompt: string;
  points: number;
  options: { label: string; correct: boolean }[];
  answerKeys: string[];
  tags: string[];
  levelId: string | null;
  levelName: string;
  subjectId: string | null;
  subjectName: string;
  /** A creator item's context, copied from its virtual class. */
  subjectLabel: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  /** Whether the caller may delete it. */
  deletable: boolean;
  interaction?: InteractionConfig | null;
  scoring?: ScoringMode | null;
}

/** Every field optional - see `GET /api/v1/question-bank`. */
export interface QuestionBankQuery {
  levelId?: string | null;
  subjectId?: string | null;
  subjectLabel?: string | null;
  questionType?: QuestionType | null;
  tag?: string | null;
  q?: string | null;
  mine?: boolean;
}

/** The query string for a bank search - shared by the school and creator banks. */
export function questionBankParams(query: QuestionBankQuery, page: number, size: number): string {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === "" || value === false) continue;
    params.set(key, String(value));
  }
  return params.toString();
}

/** The school's question bank, newest first (interaction-quiz.md Phase 0B). */
export function searchQuestionBank(query: QuestionBankQuery, page = 0, size = 20): Promise<Page<QuestionBankItemView>> {
  return apiFetch<Page<QuestionBankItemView>>(`/api/v1/question-bank?${questionBankParams(query, page, size)}`);
}

export function deleteQuestionBankItem(itemId: string): Promise<void> {
  return apiFetch<void>(`/api/v1/question-bank/${itemId}`, { method: "DELETE" });
}

/** Copies one editor question - saved or not - into the school's bank. It must be complete enough to publish (422 otherwise). */
export function saveTakeHomeQuizQuestionToBank(quizId: string, question: QuestionCommand): Promise<QuestionBankItemView> {
  return apiFetch<QuestionBankItemView>(`${BASE}/${quizId}/bank-items`, {
    method: "POST",
    body: JSON.stringify(question),
  });
}

/**
 * Copies bank items out as new, unsaved questions (every id `null`) in the given order - the
 * editor appends them and saves them through {@link saveTakeHomeQuizQuestions}, the import shape.
 */
export function addTakeHomeQuizQuestionsFromBank(quizId: string, itemIds: string[]): Promise<QuestionCommand[]> {
  return apiFetch<{ questions: QuestionCommand[] }>(`${BASE}/${quizId}/questions/from-bank`, {
    method: "POST",
    body: JSON.stringify({ itemIds }),
  }).then((response) => response.questions);
}

export function fetchQuestionTemplate(format: QuestionTemplateFormat): Promise<Blob> {
  return apiFetchBlob(`${BASE}/question-template?format=${format}`);
}

/** The per-row problems of a rejected question import, or an empty list for any other error. */
export function questionImportErrors(error: unknown): QuestionImportRowError[] {
  if (!(error instanceof ApiError) || !error.problem?.type?.endsWith("/question-import-invalid")) {
    return [];
  }
  const errors = error.problem.errors as unknown;
  return Array.isArray(errors) ? (errors as QuestionImportRowError[]) : [];
}

export function deleteTakeHomeQuiz(quizId: string): Promise<void> {
  return apiFetch<void>(`${BASE}/${quizId}`, { method: "DELETE" });
}

export function getTakeHomeQuizValidation(quizId: string): Promise<PublishReadinessView> {
  return apiFetch<PublishReadinessView>(`${BASE}/${quizId}/validation`);
}

export function getAuthorableSubjects(classId: string): Promise<AuthorableSubjectView[]> {
  return apiFetch<AuthorableSubjectView[]>(`${BASE}/authorable-subjects?classId=${classId}`);
}

/** Whole-class staff only - empty for a subject-teach-only teacher. */
export function getAuthorableSubjectGroups(classId: string): Promise<AuthorableSubjectGroupView[]> {
  return apiFetch<AuthorableSubjectGroupView[]>(`${BASE}/authorable-subject-groups?classId=${classId}`);
}

/** The classes a quiz authored in `classId` for `target` may be shared with - every arm of the level and branch, `classId` included. */
export function getShareableClasses(classId: string, target: SubjectTarget): Promise<SharedClassView[]> {
  const params = new URLSearchParams({ classId });
  if (target.subjectId) params.set("subjectId", target.subjectId);
  if (target.subjectGroupId) params.set("subjectGroupId", target.subjectGroupId);
  return apiFetch<SharedClassView[]>(`${BASE}/shareable-classes?${params.toString()}`);
}

/** The students of `classId` and the chosen arms `classIds` a quiz may be narrowed to, class by class. */
export function getEligibleStudents(
  classId: string,
  target: SubjectTarget,
  termId: string,
  classIds: string[],
): Promise<EligibleStudentView[]> {
  const params = new URLSearchParams({ classId, termId });
  if (target.subjectId) params.set("subjectId", target.subjectId);
  if (target.subjectGroupId) params.set("subjectGroupId", target.subjectGroupId);
  classIds.filter((id) => id !== classId).forEach((id) => params.append("classIds", id));
  return apiFetch<EligibleStudentView[]>(`${BASE}/eligible-students?${params.toString()}`);
}

/** Mirrors backend takehomequiz.application.port.in.ShareTargetClassView - another class (level) a copy may be sent to. */
export interface QuizShareTargetClassView {
  levelId: string;
  levelName: string;
  classrooms: { classId: string; className: string; alreadyShared: boolean }[];
}

/** Mirrors backend takehomequiz.application.port.in.ShareTargetSubjectsView - only midterm-eligible subjects, and no groups, for a Midterm quiz. */
export interface QuizShareTargetSubjectsView {
  subjects: AuthorableSubjectView[];
  subjectGroups: AuthorableSubjectGroupView[];
}

/** Mirrors backend takehomequiz.application.port.in.ShareResultView - the published copy, its classrooms, and what publishing it did. */
export interface QuizShareResultView {
  quizId: string;
  classes: SharedClassView[];
  tokensMinted: number;
  guardiansNotified: number;
}

/** Mirrors backend TakeHomeQuizController.ShareTakeHomeQuizRequest - exactly one of `subjectId`/`subjectGroupId`. */
export interface ShareTakeHomeQuizRequest {
  levelId: string;
  classIds: string[];
  subjectId: string | null;
  subjectGroupId: string | null;
}

/** The other classes of the quiz's branch a copy may be sent to, each with its classrooms. */
export function getQuizShareTargets(quizId: string): Promise<QuizShareTargetClassView[]> {
  return apiFetch<QuizShareTargetClassView[]>(`${BASE}/${quizId}/share-targets`);
}

/** The subjects and subject groups of `levelId` a copy may be filed under. */
export function getQuizShareTargetSubjects(quizId: string, levelId: string): Promise<QuizShareTargetSubjectsView> {
  return apiFetch<QuizShareTargetSubjectsView>(`${BASE}/${quizId}/share-targets/${levelId}/subjects`);
}

/** Copies the quiz into classrooms of another class and publishes the copy straight away. */
export function shareTakeHomeQuiz(quizId: string, request: ShareTakeHomeQuizRequest): Promise<QuizShareResultView> {
  return apiFetch<QuizShareResultView>(`${BASE}/${quizId}/share`, { method: "POST", body: JSON.stringify(request) });
}

export function publishTakeHomeQuiz(quizId: string): Promise<PublishOutcomeView> {
  return apiFetch<PublishOutcomeView>(`${BASE}/${quizId}/publish`, { method: "POST" });
}

export function getTakeHomeQuizLinks(quizId: string): Promise<StudentLinkView[]> {
  return apiFetch<StudentLinkView[]>(`${BASE}/${quizId}/links`);
}

export function reissueTakeHomeQuizLink(quizId: string, studentId: string): Promise<StudentLinkView> {
  return apiFetch<StudentLinkView>(`${BASE}/${quizId}/links/${studentId}/reissue`, { method: "POST" });
}

export function issueMissingTakeHomeQuizLinks(quizId: string): Promise<PublishOutcomeView> {
  return apiFetch<PublishOutcomeView>(`${BASE}/${quizId}/links/issue-missing`, { method: "POST" });
}

/** Revokes only live tokens belonging to a student who now has a portal login and hasn't started an attempt yet (Phase 35I.4). */
export function revokeSupersededTakeHomeQuizLinks(quizId: string): Promise<RevokeSupersededLinksOutcome> {
  return apiFetch<RevokeSupersededLinksOutcome>(`${BASE}/${quizId}/links/revoke-superseded`, { method: "POST" });
}

export function exportTakeHomeQuizLinks(quizId: string): Promise<Blob> {
  return apiFetchBlob(`${BASE}/${quizId}/links/export`);
}

/** Mirrors backend takehomequiz.application.port.in.ReviewTakeHomeQuizResultsUseCase.AttemptState (Phase 20E) - deliberately a separate type from `AttemptState` in `publicTakeHomeQuiz.ts`, even though the values coincide, matching the backend's own "distinct staff vs. public shapes" precedent. */
export type TakeHomeQuizAttemptState = "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED";

/** Mirrors backend ReviewTakeHomeQuizResultsUseCase.StudentRef - a non-submitter's identity only. */
export interface TakeHomeQuizStudentRef {
  studentId: string;
  fullName: string;
}

/** Mirrors backend ReviewTakeHomeQuizResultsUseCase.StudentResultRowView. */
export interface StudentResultRowView {
  studentId: string;
  fullName: string;
  admissionNumber: string;
  attemptState: TakeHomeQuizAttemptState;
  autoScore: number | null;
  adjustedScore: number | null;
  effectiveScore: number | null;
  submittedAt: string | null;
  autoSubmitted: boolean;
  resetCount: number;
  /** The class the student took it in - a quiz shared across arms spans several. */
  className?: string | null;
  /**
   * Whether the caller may adjust or reset this student's attempt - everyone who may change the quiz,
   * plus the teacher of the student's own class on a quiz shared across arms. Absent (a creator's
   * class quiz) means yes.
   */
  manageable?: boolean;
}

/** Mirrors backend ReviewTakeHomeQuizResultsUseCase.TakeHomeQuizResultsView. */
export interface TakeHomeQuizResultsView {
  totalPoints: number;
  rosterSize: number;
  submittedCount: number;
  rows: StudentResultRowView[];
  nonSubmitters: TakeHomeQuizStudentRef[];
}

/** Mirrors backend ReviewTakeHomeQuizResultsUseCase.AnsweredQuestionView - the staff, answer-key-carrying counterpart to `publicTakeHomeQuiz.ts`'s `PublicQuestionView`, which never carries one. */
export interface AnsweredQuestionView {
  questionId: string;
  position: number;
  questionType: QuestionType;
  /** Sanitized HTML - see backend `takehomequiz.domain.QuizRichText`. Render with `RichContent`, never as plain text. */
  prompt: string;
  points: number;
  options: TakeHomeQuizOptionView[];
  answerKeys: TakeHomeQuizAnswerKeyView[];
  selectedOptionIds: string[];
  textAnswer: string | null;
  awardedPoints: number | null;
  correct: boolean | null;
  /** An interactive question's config (answer included), the student's response, and the per-part feedback frozen at submit. */
  interaction?: InteractionConfig | null;
  scoring?: ScoringMode | null;
  response?: InteractionResponse | null;
  parts?: PartFeedback[];
  stimulusId?: string | null;
}

/** Mirrors backend ReviewTakeHomeQuizResultsUseCase.StudentAttemptDetailView. */
export interface StudentAttemptDetailView {
  studentId: string;
  fullName: string;
  attemptState: TakeHomeQuizAttemptState;
  autoScore: number | null;
  adjustedScore: number | null;
  effectiveScore: number | null;
  adjustmentReason: string | null;
  submittedAt: string | null;
  autoSubmitted: boolean;
  questions: AnsweredQuestionView[];
  stimuli?: TakeHomeQuizStimulusView[];
}

export interface AdjustScoreRequest {
  newScore: number;
  reason: string;
}

export function getTakeHomeQuizResults(quizId: string): Promise<TakeHomeQuizResultsView> {
  return apiFetch<TakeHomeQuizResultsView>(`${BASE}/${quizId}/results`);
}

/** Mirrors backend `takehomequiz.domain.QuizAnalytics` - derived at read time from submitted attempts only. */
export interface QuizAnalytics {
  totalPoints: number;
  participation: QuizParticipation;
  scores: QuizScoreSummary;
  /** Null for an untimed quiz. */
  timing: QuizTiming | null;
  /** Hardest first (lowest average share of points), then by position. */
  questions: QuizQuestionStats[];
  /** Topic mastery, one row per tag any question carries, weakest first; empty when nothing is tagged. */
  tags: QuizTagStats[];
}

/** A tag's questions pooled: the share of their points earned in submitted attempts (null until someone submits). */
export interface QuizTagStats {
  tag: string;
  questionCount: number;
  points: number;
  averagePercent: number | null;
}

export interface QuizParticipation {
  rosterSize: number;
  started: number;
  submitted: number;
  inProgress: number;
  notStarted: number;
}

/** Every figure is null until someone submits. `bands` are ten 10% score bands, the last including 100%. */
export interface QuizScoreSummary {
  mean: number | null;
  median: number | null;
  highest: number | null;
  lowest: number | null;
  standardDeviation: number | null;
  meanPercent: number | null;
  bands: { fromPercent: number; toPercent: number; count: number }[];
}

/** Seconds, over attempts the student submitted themselves; auto-submitted ones count as timed out. */
export interface QuizTiming {
  durationMinutes: number;
  measuredCount: number;
  averageSeconds: number | null;
  medianSeconds: number | null;
  fastestSeconds: number | null;
  slowestSeconds: number | null;
  timedOutCount: number;
  timedOutPercent: number | null;
  averageTimeUsedPercent: number | null;
}

export interface QuizQuestionStats {
  questionId: string;
  position: number;
  questionType: QuestionType;
  /** Sanitized HTML - render with `RichContent`. */
  prompt: string;
  points: number;
  answeredCount: number;
  correctCount: number;
  correctPercent: number | null;
  averagePoints: number | null;
  options: QuizOptionStats[];
  commonWrongAnswers: { answer: string; count: number }[];
  /** A wrong option was picked more often than every correct one - often a wrong key or an ambiguous question. */
  distractorFlag: boolean;
  /** The average share of the question's points earned - equals `correctPercent` for an all-or-nothing question. */
  averagePercent?: number | null;
  /** An interactive question's scored parts (a zone, a pair, an item...), in the question's own order; empty otherwise. */
  parts: QuizPartStats[];
}

/**
 * One scored part of an interactive question, from each submitted answer's frozen feedback.
 * `label`/`expectedLabel` are sanitized HTML, or null (a diagram zone has no name; a hotspot target
 * has no expected answer). `topWrong` lists the answers the part was most often confused with.
 */
export interface QuizPartStats {
  partId: string;
  position: number;
  label: string | null;
  expectedLabel: string | null;
  correctCount: number;
  correctPercent: number | null;
  unansweredCount: number;
  topWrong: { ref: string; label: string; count: number }[];
}

export interface QuizOptionStats {
  optionId: string;
  position: number;
  /** Sanitized HTML - render with `RichContent`. */
  label: string;
  correct: boolean;
  pickedCount: number;
  pickedPercent: number | null;
}

export function getTakeHomeQuizAnalytics(quizId: string): Promise<QuizAnalytics> {
  return apiFetch<QuizAnalytics>(`${BASE}/${quizId}/analytics`);
}

export function getStudentTakeHomeQuizResult(
  quizId: string,
  studentId: string,
): Promise<StudentAttemptDetailView> {
  return apiFetch<StudentAttemptDetailView>(`${BASE}/${quizId}/results/${studentId}`);
}

export function adjustTakeHomeQuizScore(
  quizId: string,
  studentId: string,
  request: AdjustScoreRequest,
): Promise<StudentResultRowView> {
  return apiFetch<StudentResultRowView>(`${BASE}/${quizId}/results/${studentId}/score`, {
    method: "PUT",
    body: JSON.stringify(request),
  });
}

export function clearTakeHomeQuizScoreAdjustment(
  quizId: string,
  studentId: string,
): Promise<StudentResultRowView> {
  return apiFetch<StudentResultRowView>(`${BASE}/${quizId}/results/${studentId}/score`, { method: "DELETE" });
}

export function resetTakeHomeQuizAttempt(quizId: string, studentId: string): Promise<StudentResultRowView> {
  return apiFetch<StudentResultRowView>(`${BASE}/${quizId}/results/${studentId}/reset`, { method: "POST" });
}

/**
 * Mirrors backend takehomequiz.application.port.in.PreflightView (Phase 20F) - the mandatory
 * confirmation screen's data. `nonSubmitters` is exactly who `publishTakeHomeQuizResults` will
 * score 0 and write back if `confirmNonSubmitterZeros` is true. `willWriteBack` is false for a
 * NORMAL quiz or whenever `blockers` is non-empty. `midtermMax` is null for a NORMAL quiz or when
 * the level's midterm maximum couldn't be resolved.
 */
export interface PreflightView {
  canPublish: boolean;
  blockers: string[];
  nonSubmitters: TakeHomeQuizStudentRef[];
  submittedCount: number;
  rosterSize: number;
  willWriteBack: boolean;
  midtermMax: number | null;
}

export interface PublishResultsRequest {
  confirmNonSubmitterZeros: boolean;
}

/** Mirrors backend takehomequiz.application.port.in.WriteBackOutcomeView. */
export interface WriteBackOutcomeView {
  published: boolean;
  scoresWritten: number;
  perStudent: TakeHomeQuizRowOutcome[];
}

export function getPublishResultsPreflight(quizId: string): Promise<PreflightView> {
  return apiFetch<PreflightView>(`${BASE}/${quizId}/publish-results/preflight`);
}

export function publishTakeHomeQuizResults(
  quizId: string,
  confirmNonSubmitterZeros: boolean,
): Promise<WriteBackOutcomeView> {
  return apiFetch<WriteBackOutcomeView>(`${BASE}/${quizId}/publish-results`, {
    method: "POST",
    body: JSON.stringify({ confirmNonSubmitterZeros } satisfies PublishResultsRequest),
  });
}

export function unpublishTakeHomeQuizResults(quizId: string): Promise<void> {
  return apiFetch<void>(`${BASE}/${quizId}/unpublish-results`, { method: "POST" });
}
