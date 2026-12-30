import { apiFetch, apiUrl } from "@/api/client";
import {
  mockAnswersBody,
  type MyMockAttempt,
  type MyMockExamsExam,
  type MyTopicScore,
} from "@/api/mockExams";
import type { AnswerCommand, AttemptClockView } from "@/api/publicTakeHomeQuiz";
import type { Page } from "@/api/types";

/** Mock exams for visitors without an account: browsing them all and taking the free ones. */

/** Mirrors backend PublicMockExamsUseCase.PublicMockView. */
export interface PublicMock {
  id: string;
  title: string;
  examId: string;
  examName: string;
  /** Left out when the exam has no logo. */
  examLogoFileId?: string;
  subjectName: string;
  durationMinutes: number;
  questionCount: number;
  /** Can be taken without an account. */
  free: boolean;
}

/** Mirrors backend PublicMockExamsUseCase.PublicMockDetailView. */
export interface PublicMockDetail extends PublicMock {
  instructions?: string;
}

/** Mirrors backend PublicMockExamsUseCase.ResultView. It never has the answers. */
export interface GuestMockResult {
  /** The time ran out first. */
  autoSubmitted: boolean;
  score: number;
  totalPoints: number;
  /** Weakest first. */
  topics: MyTopicScore[];
}

export interface PublicMockSearch {
  examId?: string;
  subjectId?: string;
  free?: boolean;
}

const MOCKS = "/api/v1/public/mock-exams";

function attemptPath(token: string): string {
  return `/api/v1/public/mock-exam-attempts/${encodeURIComponent(token)}`;
}

/** The exams and subjects that have a mock. */
export function listPublicExams(): Promise<MyMockExamsExam[]> {
  return apiFetch<MyMockExamsExam[]>(`${MOCKS}/exams`, { authenticated: false });
}

/** An `<img src>` for an exam's logo. It is public, so signed-in pages use it too. */
export function examLogoUrl(examId: string, logoFileId: string): string {
  return apiUrl(
    `${MOCKS}/exams/${encodeURIComponent(examId)}/logo?v=${encodeURIComponent(logoFileId)}`,
  );
}

/** 12 a page, free ones first. */
export function searchPublicMocks(
  { examId, subjectId, free }: PublicMockSearch,
  page: number,
): Promise<Page<PublicMock>> {
  const params = new URLSearchParams({ page: String(page) });
  if (examId) params.set("examId", examId);
  if (subjectId) params.set("subjectId", subjectId);
  if (free) params.set("free", "true");
  return apiFetch<Page<PublicMock>>(`${MOCKS}?${params}`, { authenticated: false });
}

export function getPublicMock(id: string): Promise<PublicMockDetail> {
  return apiFetch<PublicMockDetail>(`${MOCKS}/${encodeURIComponent(id)}`, { authenticated: false });
}

/** Starts a free mock. The token is the only key to the attempt and is only ever returned here. */
export function startGuestMock(
  id: string,
  captchaToken: string | null,
): Promise<{ token: string }> {
  return apiFetch<{ token: string }>(`${MOCKS}/${encodeURIComponent(id)}/attempts`, {
    method: "POST",
    authenticated: false,
    body: JSON.stringify({ captchaToken }),
  });
}

export function getGuestMockAttempt(token: string): Promise<MyMockAttempt> {
  return apiFetch<MyMockAttempt>(attemptPath(token), { authenticated: false });
}

export function saveGuestMockAnswers(
  token: string,
  answers: AnswerCommand[],
): Promise<AttemptClockView> {
  return apiFetch<AttemptClockView>(`${attemptPath(token)}/answers`, {
    method: "PUT",
    authenticated: false,
    body: mockAnswersBody(answers),
  });
}

export function submitGuestMock(token: string, answers: AnswerCommand[]): Promise<void> {
  return apiFetch<void>(`${attemptPath(token)}/submit`, {
    method: "POST",
    authenticated: false,
    body: mockAnswersBody(answers),
  });
}

/** 404 until submitted. */
export function getGuestMockResult(token: string): Promise<GuestMockResult> {
  return apiFetch<GuestMockResult>(`${attemptPath(token)}/result`, { authenticated: false });
}

export function guestMockImageUrl(token: string, fileId: string): string {
  return apiUrl(`${attemptPath(token)}/images/${encodeURIComponent(fileId)}`);
}
