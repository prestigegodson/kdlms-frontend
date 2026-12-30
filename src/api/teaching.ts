import { apiFetch } from "@/api/client";
import type { Page } from "@/api/types";
import type { DayOfWeek } from "@/api/virtualClasses";

/** What tutors teach, and the platform-wide subject and exam list they pick from. */

export type CatalogKind = "SUBJECT" | "EXAM";
/** PENDING is a tutor's suggestion, never shown publicly until a system admin approves it. */
export type CatalogStatus = "ACTIVE" | "PENDING" | "RETIRED";

/** Mirrors backend creator.domain.LearnerLevel. */
export type LearnerLevel =
  "EARLY_YEARS" | "PRIMARY" | "JUNIOR_SECONDARY" | "SENIOR_SECONDARY" | "UNIVERSITY" | "ADULT";

export const LEARNER_LEVELS: { value: LearnerLevel; label: string; ages: string }[] = [
  { value: "EARLY_YEARS", label: "Early years", ages: "under 6" },
  { value: "PRIMARY", label: "Primary", ages: "ages 6–11" },
  { value: "JUNIOR_SECONDARY", label: "Junior secondary", ages: "ages 11–14" },
  { value: "SENIOR_SECONDARY", label: "Senior secondary", ages: "ages 14–18" },
  { value: "UNIVERSITY", label: "University", ages: "ages 18+" },
  { value: "ADULT", label: "Adult", ages: "any adult learner" },
];

/** Mirror backend creator.domain.TeachingProfile, MyTeachingService and CatalogItem. */
export const MAX_SUBJECTS = 30;
export const MAX_EXAMS = 20;
export const MAX_HOURS = 42;
export const MAX_AREA_LENGTH = 100;
export const MAX_PENDING_SUGGESTIONS = 5;
export const MAX_CATALOG_NAME = 80;

export interface TeachingItem {
  id: string;
  name: string;
  status: CatalogStatus;
}

/** Minutes count from midnight in the tutor's timezone; 1440 is the end of the day. */
export interface TeachingHours {
  dayOfWeek: DayOfWeek;
  startMinute: number;
  endMinute: number;
}

/** Mirrors backend creator.application.port.in.TeachingView. */
export interface TeachingDetails {
  directoryListed: boolean;
  inPerson: boolean;
  /** ISO 3166 alpha-2. */
  country: string | null;
  region: string | null;
  city: string | null;
  subjects: { subject: TeachingItem; levels: LearnerLevel[] }[];
  exams: { exam: TeachingItem; subjects: TeachingItem[] }[];
  availability: TeachingHours[];
}

/** An item from the list by `id`, or a suggestion by `name`. */
export type TeachingItemRef = { id: string } | { name: string };

/** Mirrors backend MyTeachingController.TeachingRequest. */
export interface TeachingInput {
  directoryListed: boolean;
  inPerson: boolean;
  country: string | null;
  region: string | null;
  city: string | null;
  subjects: { subject: TeachingItemRef; levels: LearnerLevel[] }[];
  exams: { exam: TeachingItemRef; subjects: TeachingItemRef[] }[];
  availability: TeachingHours[];
}

/** Mirrors backend TutorDirectoryUseCase.TutorFiltersView. */
export interface TutorFilters {
  /** Every active subject, by name. */
  subjects: { id: string; name: string }[];
  /**
   * `subjectIds` are the subjects the exam is limited to; empty means any.
   * `compulsorySubjectIds` are those of them that aren't optional.
   */
  exams: { id: string; name: string; subjectIds: string[]; compulsorySubjectIds: string[] }[];
  /** ISO codes of the countries listed tutors teach in person in. */
  countries: string[];
}

const MY_TEACHING = "/api/v1/creator/teaching";

export function getMyTeaching(): Promise<TeachingDetails> {
  return apiFetch<TeachingDetails>(MY_TEACHING);
}

/** Replaces everything - every field, every time. */
export function updateMyTeaching(input: TeachingInput): Promise<TeachingDetails> {
  return apiFetch<TeachingDetails>(MY_TEACHING, { method: "PUT", body: JSON.stringify(input) });
}

/** Revalidated each time: the response may be cached for minutes, hiding a newly approved item. */
export function getTutorFilters(): Promise<TutorFilters> {
  return apiFetch<TutorFilters>("/api/v1/public/tutor-filters", {
    authenticated: false,
    cache: "no-cache",
  });
}

/** Mirrors backend ManageTeachingCatalogUseCase.CatalogItemView. */
export interface CatalogItem extends TeachingItem {
  kind: CatalogKind;
  /** An exam's logo, left out when there is none. */
  logoFileId?: string;
  createdAt: string;
  /** The subjects an exam covers, including retired ones; empty means any. */
  subjects: (TeachingItem & { optional: boolean })[];
}

export interface ExamSubjectInput {
  id: string;
  optional: boolean;
}

const CATALOG = "/api/v1/admin/teaching-catalog";

/** By name; a null kind lists both. */
export function listCatalogItems(
  kind: CatalogKind | null,
  status: CatalogStatus,
  page = 0,
  size = 20,
): Promise<Page<CatalogItem>> {
  const params = new URLSearchParams({ status, page: String(page), size: String(size) });
  if (kind) params.set("kind", kind);
  return apiFetch<Page<CatalogItem>>(`${CATALOG}?${params}`);
}

export function addCatalogItem(kind: CatalogKind, name: string): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(CATALOG, { method: "POST", body: JSON.stringify({ kind, name }) });
}

export function renameCatalogItem(id: string, name: string): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(`${CATALOG}/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name }),
  });
}

/** Replaces the subjects an exam covers; none lets tutors choose any. */
export function setExamSubjects(id: string, subjects: ExamSubjectInput[]): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(`${CATALOG}/${id}/subjects`, {
    method: "PUT",
    body: JSON.stringify({ subjects }),
  });
}

/** Sets an active exam's logo; null removes it. */
export function setExamLogo(id: string, logoFileId: string | null): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(`${CATALOG}/${id}/logo`, {
    method: "PUT",
    body: JSON.stringify({ logoFileId }),
  });
}

/** Tutors who already have it keep it, but it is no longer public and can't be picked. */
export function retireCatalogItem(id: string): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(`${CATALOG}/${id}/retire`, { method: "POST" });
}

export function reactivateCatalogItem(id: string): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(`${CATALOG}/${id}/reactivate`, { method: "POST" });
}

export function approveSuggestion(id: string): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(`${CATALOG}/${id}/approve`, { method: "POST" });
}

/** Removes the suggestion from every tutor using it, then deletes it. */
export function rejectSuggestion(id: string): Promise<void> {
  return apiFetch<void>(`${CATALOG}/${id}/reject`, { method: "POST" });
}

/** Moves every tutor using the suggestion to an active item of the same kind, then deletes it. */
export function mergeSuggestion(id: string, targetId: string): Promise<CatalogItem> {
  return apiFetch<CatalogItem>(`${CATALOG}/${id}/merge`, {
    method: "POST",
    body: JSON.stringify({ targetId }),
  });
}
