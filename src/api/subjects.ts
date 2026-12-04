import { apiFetch } from "@/api/client";
import type { Page } from "@/api/types";

export type SubjectStatus = "ACTIVE" | "INACTIVE";

/**
 * Which assessment periods a graded subject is assessed in. A midterm-only
 * subject has no exam column and is left off end-of-term results; an
 * exam-only one has no midterm column and is left off mid-term results.
 */
export type SubjectAssessmentPeriods = "BOTH" | "MIDTERM_ONLY" | "EXAM_ONLY";

/** Mirrors backend academics.application.port.in.SubjectView. */
export interface SubjectView {
  id: string;
  schoolId: string;
  levelId: string;
  name: string;
  code?: string;
  subjectGroupId?: string;
  subjectGroupName?: string;
  /** Which of terms 1-3 this subject is taught in, ascending - e.g. [1, 2, 3] or [3]. */
  termNumbers: number[];
  /**
   * When true, only students explicitly registered for it take it (via the
   * student subjects panel / class registration screen) - default false
   * means every student at the level takes it, unchanged from before this
   * flag existed. Toggling it once any score/rating has been recorded is
   * rejected by the backend (422), in either direction.
   */
  selective: boolean;
  /**
   * False for a non-graded subject (e.g. Assembly): still taught, but never
   * assessed and left off every broadsheet, result view and report card.
   * Can be flipped any time - recorded scores are hidden, not deleted.
   */
  graded: boolean;
  /**
   * Removing a period that already has recorded marks is rejected by the
   * backend (422); adding one is always allowed.
   */
  assessmentPeriods: SubjectAssessmentPeriods;
  status: SubjectStatus;
}

export interface CreateSubjectRequest {
  levelId: string;
  name: string;
  code?: string;
  /** Optional; when set, must be a subject group of this same level. */
  subjectGroupId?: string;
  /** Optional; omit or leave empty to default to every term. */
  termNumbers?: number[];
  /** Defaults to false (mandatory) when omitted. */
  selective?: boolean;
  /** Defaults to true when omitted; false makes it non-graded. */
  graded?: boolean;
  /** Defaults to BOTH when omitted. */
  assessmentPeriods?: SubjectAssessmentPeriods;
}

export interface UpdateSubjectRequest {
  name: string;
  code?: string;
  /** Optional; when set, must be a subject group of the subject's level. */
  subjectGroupId?: string;
  /**
   * Optional; omit or leave empty to default to every term. Narrowing away a
   * term with recorded assessments is rejected by the backend.
   */
  termNumbers?: number[];
  /** Changing this once any score/rating has been recorded is rejected (422). */
  selective?: boolean;
  /** Defaults to true when omitted; false makes it non-graded. */
  graded?: boolean;
  /** Defaults to BOTH when omitted. */
  assessmentPeriods?: SubjectAssessmentPeriods;
}

const BASE = "/api/v1/subjects";

/** {@code levelId} narrows to one level; omit to list every subject of the caller's school. */
export function listSubjects(levelId?: string, page = 0, size = 200): Promise<Page<SubjectView>> {
  const levelParam = levelId ? `&levelId=${levelId}` : "";
  return apiFetch<Page<SubjectView>>(`${BASE}?page=${page}&size=${size}${levelParam}`);
}

export function createSubject(request: CreateSubjectRequest): Promise<SubjectView> {
  return apiFetch<SubjectView>(BASE, { method: "POST", body: JSON.stringify(request) });
}

export function updateSubject(subjectId: string, request: UpdateSubjectRequest): Promise<SubjectView> {
  return apiFetch<SubjectView>(`${BASE}/${subjectId}`, { method: "PUT", body: JSON.stringify(request) });
}

export function activateSubject(subjectId: string): Promise<void> {
  return apiFetch<void>(`${BASE}/${subjectId}/activate`, { method: "PATCH" });
}

export function deactivateSubject(subjectId: string): Promise<void> {
  return apiFetch<void>(`${BASE}/${subjectId}/deactivate`, { method: "PATCH" });
}

/** Rejected server-side (422) once any score or rating has been recorded for the subject. */
export function deleteSubject(subjectId: string): Promise<void> {
  return apiFetch<void>(`${BASE}/${subjectId}`, { method: "DELETE" });
}

/** Mirrors backend academics ManageSubjectsUseCase.SubjectCopyOutcome. {@code createdSubjectId} is unset on a failed row. */
export interface SubjectCopyOutcome {
  sourceSubjectId: string;
  createdSubjectId?: string;
  success: boolean;
  message?: string;
}

/** Mirrors backend academics ManageSubjectsUseCase.CopyResult. */
export interface SubjectCopyResult {
  outcomes: SubjectCopyOutcome[];
}

export interface CopySubjectsRequest {
  sourceLevelId: string;
  targetLevelId: string;
  subjectIds: string[];
}

/**
 * Bulk-creates copies of another level's subjects on the target level -
 * name, code, terms taught, and the selective flag carry over. A row whose
 * name already exists on the target level is skipped and reported as a
 * failed outcome rather than failing the whole copy.
 */
export function copySubjects(request: CopySubjectsRequest): Promise<SubjectCopyResult> {
  return apiFetch<SubjectCopyResult>(`${BASE}/copy`, { method: "POST", body: JSON.stringify(request) });
}

/** Mirrors backend academics BulkDeleteSubjectsUseCase.SubjectDeleteOutcome. {@code message} is unset on a successful row. */
export interface SubjectDeleteOutcome {
  subjectId: string;
  success: boolean;
  message?: string;
}

/** Mirrors backend academics BulkDeleteSubjectsUseCase.BulkDeleteResult. */
export interface SubjectBulkDeleteResult {
  outcomes: SubjectDeleteOutcome[];
}

/**
 * SCHOOL_ADMIN-only. Deletes each selected subject under the same rules as
 * {@link deleteSubject}; a subject that can't be deleted (e.g. recorded
 * assessments) is reported as a failed outcome rather than failing the rest.
 */
export function bulkDeleteSubjects(subjectIds: string[]): Promise<SubjectBulkDeleteResult> {
  return apiFetch<SubjectBulkDeleteResult>(`${BASE}/bulk-delete`, {
    method: "POST",
    body: JSON.stringify({ subjectIds }),
  });
}
