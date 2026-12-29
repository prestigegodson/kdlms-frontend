import { apiFetch } from "@/api/client";
import type { Page } from "@/api/types";

/** KDLMS's own mock exams, set up by system admins. */

/** Mirrors backend mockexam.domain.Topic. */
export const MAX_TOPIC_NAME = 80;

export type TopicStatus = "ACTIVE" | "RETIRED";

/** Mirrors backend ManageTopicsUseCase.TopicView. */
export interface Topic {
  id: string;
  name: string;
  status: TopicStatus;
}

/** Mirrors backend ManageTopicsUseCase.SubjectTopicsView. */
export interface SubjectTopics {
  subjectId: string;
  subjectName: string;
  /** Active and retired, by name. */
  topics: Topic[];
}

const MOCK_EXAMS = "/api/v1/admin/mock-exams";

export function listTopics(subjectId: string): Promise<SubjectTopics> {
  return apiFetch<SubjectTopics>(`${MOCK_EXAMS}/subjects/${subjectId}/topics`);
}

export function addTopic(subjectId: string, name: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/subjects/${subjectId}/topics`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function renameTopic(id: string, name: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/topics/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name }),
  });
}

export function retireTopic(id: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/topics/${id}/retire`, { method: "POST" });
}

export function reactivateTopic(id: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/topics/${id}/reactivate`, { method: "POST" });
}

/** An active exam with the active subjects questions can be written for. Mirrors backend ExamCatalog.CatalogExam. */
export interface MockExamCatalogExam {
  id: string;
  name: string;
  subjects: { id: string; name: string }[];
}

export function listExams(): Promise<MockExamCatalogExam[]> {
  return apiFetch<MockExamCatalogExam[]>(`${MOCK_EXAMS}/exams`);
}

export type MockQuestionType = "SINGLE_CHOICE" | "MULTI_CHOICE" | "FILL_IN_THE_GAP";
export type MockQuestionStatus = "ACTIVE" | "RETIRED";

/** Mirrors backend ManageQuestionsUseCase.QuestionSummaryView. */
export interface MockQuestionSummary {
  id: string;
  type: MockQuestionType;
  /** The start of the prompt without markup; empty when it is only an image. */
  text: string;
  points: number;
  /** Left out when there is none. */
  topicName?: string;
  hasPassage: boolean;
  status: MockQuestionStatus;
}

export interface MockQuestionOption {
  id: string;
  label: string;
  correct: boolean;
}

/** Mirrors backend ManageQuestionsUseCase.QuestionView. The topic, passage and each part of the explanation are left out when there is none. */
export interface MockQuestion {
  id: string;
  examId: string;
  subjectId: string;
  topicId?: string;
  topicName?: string;
  passageId?: string;
  passageTitle?: string;
  type: MockQuestionType;
  prompt: string;
  points: number;
  options: MockQuestionOption[];
  acceptedAnswers: string[];
  explanation?: string;
  explanationVideoFileId?: string;
  status: MockQuestionStatus;
}

/** Mirrors backend AdminMockExamQuestionsController.QuestionRequest. A null option id is a new option. */
export interface MockQuestionInput {
  topicId: string | null;
  passageId: string | null;
  type: MockQuestionType;
  prompt: string;
  points: number;
  options: { id: string | null; label: string; correct: boolean }[];
  acceptedAnswers: string[];
  explanation: string;
  explanationVideoFileId: string | null;
}

export interface MockQuestionFilter {
  examId: string;
  subjectId: string;
  status: MockQuestionStatus;
  /** Empty strings mean any. */
  topicId: string;
  type: MockQuestionType | "";
  text: string;
}

/** Newest first. */
export function listQuestions(
  { examId, subjectId, status, topicId, type, text }: MockQuestionFilter,
  page: number,
  size = 20,
): Promise<Page<MockQuestionSummary>> {
  const params = new URLSearchParams({
    examId,
    subjectId,
    status,
    page: String(page),
    size: String(size),
  });
  if (topicId) params.set("topicId", topicId);
  if (type) params.set("type", type);
  if (text.trim()) params.set("q", text.trim());
  return apiFetch<Page<MockQuestionSummary>>(`${MOCK_EXAMS}/questions?${params}`);
}

export function getQuestion(id: string): Promise<MockQuestion> {
  return apiFetch<MockQuestion>(`${MOCK_EXAMS}/questions/${id}`);
}

export function createQuestion(
  examId: string,
  subjectId: string,
  question: MockQuestionInput,
): Promise<MockQuestion> {
  return apiFetch<MockQuestion>(`${MOCK_EXAMS}/questions`, {
    method: "POST",
    body: JSON.stringify({ examId, subjectId, question }),
  });
}

export function editQuestion(id: string, question: MockQuestionInput): Promise<MockQuestion> {
  return apiFetch<MockQuestion>(`${MOCK_EXAMS}/questions/${id}`, {
    method: "PUT",
    body: JSON.stringify(question),
  });
}

export function retireQuestion(id: string): Promise<void> {
  return apiFetch<void>(`${MOCK_EXAMS}/questions/${id}/retire`, { method: "POST" });
}

export function reactivateQuestion(id: string): Promise<void> {
  return apiFetch<void>(`${MOCK_EXAMS}/questions/${id}/reactivate`, { method: "POST" });
}

/** Mirror backend mockexam.domain.Passage and MockExamRichText. */
export const MAX_PASSAGE_TITLE = 200;
export const MAX_MOCK_EXAM_IMAGES = 20;

export interface MockPassageSummary {
  id: string;
  title: string;
  /** Includes retired questions. */
  questionCount: number;
}

export interface MockPassage {
  id: string;
  examId: string;
  subjectId: string;
  title: string;
  body: string;
}

/** Newest first. */
export function listPassages(
  examId: string,
  subjectId: string,
  page = 0,
  size = 20,
): Promise<Page<MockPassageSummary>> {
  const params = new URLSearchParams({
    examId,
    subjectId,
    page: String(page),
    size: String(size),
  });
  return apiFetch<Page<MockPassageSummary>>(`${MOCK_EXAMS}/passages?${params}`);
}

export function getPassage(id: string): Promise<MockPassage> {
  return apiFetch<MockPassage>(`${MOCK_EXAMS}/passages/${id}`);
}

export function createPassage(
  examId: string,
  subjectId: string,
  title: string,
  body: string,
): Promise<MockPassage> {
  return apiFetch<MockPassage>(`${MOCK_EXAMS}/passages`, {
    method: "POST",
    body: JSON.stringify({ examId, subjectId, title, body }),
  });
}

export function editPassage(id: string, title: string, body: string): Promise<MockPassage> {
  return apiFetch<MockPassage>(`${MOCK_EXAMS}/passages/${id}`, {
    method: "PUT",
    body: JSON.stringify({ title, body }),
  });
}

/** Refused while any question uses it. */
export function deletePassage(id: string): Promise<void> {
  return apiFetch<void>(`${MOCK_EXAMS}/passages/${id}`, { method: "DELETE" });
}
