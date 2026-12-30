import { apiFetch, apiFetchBlob } from "@/api/client";
import type { MediaStreamUrlView } from "@/api/learning";
import type {
  AnswerCommand,
  AttemptClockView,
  QuizAttemptView,
  PublicStimulusView,
  QuizReviewView,
  ReviewQuestionView,
} from "@/api/publicTakeHomeQuiz";
import type { BillingCycle, PackagePrice, PackageStatus } from "@/api/packages";
import type { InteractionConfig } from "@/api/takeHomeQuizzes";
import type { Page } from "@/api/types";
import type { SupportedCurrency } from "@/utils/currency";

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

/** Mirrors backend ManageTopicsUseCase.ExamSubjectTopicsView. */
export interface ExamSubjectTopics {
  examId: string;
  examName: string;
  subjectId: string;
  subjectName: string;
  /** Active and retired, by name. */
  topics: Topic[];
}

const MOCK_EXAMS = "/api/v1/admin/mock-exams";

export function listTopics(examId: string, subjectId: string): Promise<ExamSubjectTopics> {
  return apiFetch<ExamSubjectTopics>(`${MOCK_EXAMS}/exams/${examId}/subjects/${subjectId}/topics`);
}

export function addTopic(examId: string, subjectId: string, name: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/exams/${examId}/subjects/${subjectId}/topics`, {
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
  /** False when nobody set its subjects, so it covers every active one but can have no topics. */
  subjectsSet: boolean;
}

export function listExams(): Promise<MockExamCatalogExam[]> {
  return apiFetch<MockExamCatalogExam[]>(`${MOCK_EXAMS}/exams`);
}

export type MockQuestionType =
  | "SINGLE_CHOICE"
  | "MULTI_CHOICE"
  | "FILL_IN_THE_GAP"
  | "MULTI_GAP"
  | "PICK_FROM_GROUPS"
  | "IMAGE_GAP"
  | "PLOT_POINTS"
  | "SEQUENCE";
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
  /** The content of a type answered in parts, whose shape is in features/mockExams/interactions. */
  interaction?: InteractionConfig;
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
  interaction?: InteractionConfig;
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

/** Mirror backend mockexam.domain.MockExam. */
export const MAX_MOCK_TITLE = 150;
export const MAX_MOCK_INSTRUCTIONS = 2000;
export const MAX_MOCK_MINUTES = 300;
export const MAX_MOCK_QUESTIONS = 200;

export type MockExamStatus = "DRAFT" | "PUBLISHED";

/** Mirrors backend ManageMockExamsUseCase.MockExamSummaryView. */
export interface MockExamSummary {
  id: string;
  title: string;
  durationMinutes: number;
  questionCount: number;
  free: boolean;
  status: MockExamStatus;
}

/** Mirrors backend AdminMockExamsController.MockExamRequest. */
export interface MockExamInput {
  title: string;
  instructions: string;
  durationMinutes: number;
  questionCount: number;
  /** The least number of questions from each topic. The rest are drawn from the whole pool. */
  topics: { topicId: string; questionCount: number }[];
  /** Needs no package, nor even an account. */
  free: boolean;
}

/** Mirrors backend ManageMockExamsUseCase.MockExamView. The instructions are left out when there are none. */
export interface MockExam extends Omit<MockExamInput, "instructions"> {
  id: string;
  examId: string;
  subjectId: string;
  instructions?: string;
  status: MockExamStatus;
}

/** Newest first. */
export function listMocks(
  examId: string,
  subjectId: string,
  page = 0,
  size = 20,
): Promise<Page<MockExamSummary>> {
  const params = new URLSearchParams({
    examId,
    subjectId,
    page: String(page),
    size: String(size),
  });
  return apiFetch<Page<MockExamSummary>>(`${MOCK_EXAMS}/mocks?${params}`);
}

export function getMock(id: string): Promise<MockExam> {
  return apiFetch<MockExam>(`${MOCK_EXAMS}/mocks/${id}`);
}

export function createMock(
  examId: string,
  subjectId: string,
  mock: MockExamInput,
): Promise<MockExam> {
  return apiFetch<MockExam>(`${MOCK_EXAMS}/mocks`, {
    method: "POST",
    body: JSON.stringify({ examId, subjectId, mock }),
  });
}

export function editMock(id: string, mock: MockExamInput): Promise<MockExam> {
  return apiFetch<MockExam>(`${MOCK_EXAMS}/mocks/${id}`, {
    method: "PUT",
    body: JSON.stringify(mock),
  });
}

/** Refused while the pool has too few active questions. */
export function publishMock(id: string): Promise<void> {
  return apiFetch<void>(`${MOCK_EXAMS}/mocks/${id}/publish`, { method: "POST" });
}

export function unpublishMock(id: string): Promise<void> {
  return apiFetch<void>(`${MOCK_EXAMS}/mocks/${id}/unpublish`, { method: "POST" });
}

/** Mirrors backend ManageMockExamsUseCase.SamplePaperView. */
export interface SamplePaper {
  /** In the order they are asked. */
  questions: MockQuestion[];
  passages: MockPassage[];
}

/** Draws a new paper each time. */
export function drawSample(id: string): Promise<SamplePaper> {
  return apiFetch<SamplePaper>(`${MOCK_EXAMS}/mocks/${id}/sample`);
}

/** Active questions of one exam and subject. Mirrors backend ManageMockExamsUseCase.TopicAvailabilityView. */
export interface TopicAvailability {
  /** Includes questions without a topic. */
  total: number;
  /** Active and retired topics, by name. */
  topics: { topicId: string; name: string; status: TopicStatus; available: number }[];
}

export function getTopicAvailability(
  examId: string,
  subjectId: string,
): Promise<TopicAvailability> {
  return apiFetch<TopicAvailability>(
    `${MOCK_EXAMS}/topic-availability?${new URLSearchParams({ examId, subjectId })}`,
  );
}

/** Mirror backend mockexam.domain.MockExamPackage. */
export const MAX_PACKAGE_NAME = 80;
export const MAX_PACKAGE_DESCRIPTION = 500;

/** Mirrors backend ManageMockExamPackagesUseCase.PackageView. The description is left out when there is none. */
export interface MockExamPackage {
  id: string;
  name: string;
  description?: string;
  /** By name, retired exams included. */
  exams: { id: string; name: string }[];
  prices: PackagePrice[];
  status: PackageStatus;
}

/** Mirrors backend AdminMockExamPackagesController.PackageRequest. */
export interface MockExamPackageInput {
  name: string;
  description: string;
  examIds: string[];
  prices: PackagePrice[];
}

/** Active and retired, by name. */
export function listMockExamPackages(page = 0, size = 20): Promise<Page<MockExamPackage>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  return apiFetch<Page<MockExamPackage>>(`${MOCK_EXAMS}/packages?${params}`);
}

export function createMockExamPackage(input: MockExamPackageInput): Promise<MockExamPackage> {
  return apiFetch<MockExamPackage>(`${MOCK_EXAMS}/packages`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Removing an exam is refused while anyone is subscribed. */
export function editMockExamPackage(
  id: string,
  input: MockExamPackageInput,
): Promise<MockExamPackage> {
  return apiFetch<MockExamPackage>(`${MOCK_EXAMS}/packages/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function retireMockExamPackage(id: string): Promise<void> {
  return apiFetch<void>(`${MOCK_EXAMS}/packages/${id}/retire`, { method: "POST" });
}

export function reactivateMockExamPackage(id: string): Promise<void> {
  return apiFetch<void>(`${MOCK_EXAMS}/packages/${id}/reactivate`, { method: "POST" });
}

/** A package on sale, as a learner sees it. Mirrors backend MyMockExamPackagesUseCase.PackageOffer. */
export interface MockExamPackageOffer {
  id: string;
  name: string;
  description?: string;
  /** By name. */
  exams: { id: string; name: string; logoFileId?: string }[];
  prices: PackagePrice[];
  /** The last day of access, left out unless the learner has it now. */
  subscribedUntil?: string;
  /** The saved card couldn't be charged yet, so the learner may pay again with another. */
  renewalFailing: boolean;
}

export function listMyMockExamPackages(): Promise<MockExamPackageOffer[]> {
  return apiFetch<MockExamPackageOffer[]>("/api/v1/me/mock-exam-packages");
}

/** Mirrors backend MyMockExamPackagesUseCase.SubscriptionView. */
export interface MockExamSubscription {
  id: string;
  packageId: string;
  packageName: string;
  exams: string[];
  billingCycle: BillingCycle;
  startDate: string;
  /** The last paid day. */
  endDate: string;
  /** The last day of access: `endDate`, or later while a renewal is retried. */
  accessUntil: string;
  live: boolean;
  /** Whether the saved card is charged when the period ends. */
  renewing: boolean;
  renewalFailing: boolean;
  /** Automatic renewal is off and can be switched back on. */
  canResume: boolean;
  /** With `amountMinor`, what each renewal charges. Left out for older subscriptions. */
  currency?: SupportedCurrency;
  amountMinor?: number;
}

/** The learner's own, live and ended, the latest end date first. */
export function listMyMockExamSubscriptions(): Promise<MockExamSubscription[]> {
  return apiFetch<MockExamSubscription[]>("/api/v1/me/mock-exam-subscriptions");
}

/** Switching renewal off keeps access until the end of the paid period. */
export function setMockExamAutoRenew(id: string, enabled: boolean): Promise<void> {
  return apiFetch<void>(`/api/v1/me/mock-exam-subscriptions/${id}/auto-renew`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

const MY_MOCK_EXAMS = "/api/v1/me/mock-exams";

/** An exam the learner has paid for that has a mock to take. Mirrors backend MyMockExamsUseCase.ExamView. */
export interface MyMockExamsExam {
  id: string;
  name: string;
  /** Left out when there is none. */
  logoFileId?: string;
  subjects: { id: string; name: string }[];
}

export function listMyExams(): Promise<MyMockExamsExam[]> {
  return apiFetch<MyMockExamsExam[]>(`${MY_MOCK_EXAMS}/exams`);
}

/** Mirrors backend MyMockExamsUseCase.MockSummaryView. */
export interface MyMockSummary {
  id: string;
  title: string;
  durationMinutes: number;
  questionCount: number;
  /** The attempt under way, left out when there is none. */
  attemptId?: string;
}

/** Oldest first. */
export function listMyMocks(
  examId: string,
  subjectId: string,
  page = 0,
  size = 20,
): Promise<Page<MyMockSummary>> {
  const params = new URLSearchParams({
    examId,
    subjectId,
    page: String(page),
    size: String(size),
  });
  return apiFetch<Page<MyMockSummary>>(`${MY_MOCK_EXAMS}?${params}`);
}

/** Mirrors backend MyMockExamsUseCase.MockDetailView. */
export interface MyMockDetail extends MyMockSummary {
  examId: string;
  examName: string;
  /** Left out when the exam has no logo. */
  examLogoFileId?: string;
  subjectName: string;
  instructions?: string;
  /** False when the learner needs to subscribe first. */
  canStart: boolean;
}

export function getMyMock(id: string): Promise<MyMockDetail> {
  return apiFetch<MyMockDetail>(`${MY_MOCK_EXAMS}/${id}`);
}

/** Starts a new attempt, or finds the one under way. */
export function startMyMock(id: string): Promise<{ attemptId: string }> {
  return apiFetch<{ attemptId: string }>(`${MY_MOCK_EXAMS}/${id}/attempts`, { method: "POST" });
}

/** Mirrors backend MyMockExamsUseCase.AttemptSummaryView. */
export interface MyMockAttemptSummary {
  id: string;
  title: string;
  examName: string;
  subjectName: string;
  startedAt: string;
  /** With `score`, left out while unfinished. */
  submittedAt?: string;
  /** The time ran out first. */
  autoSubmitted: boolean;
  score?: number;
  totalPoints: number;
}

/** Unfinished first, then the latest submitted. */
export function listMyMockAttempts(page = 0, size = 20): Promise<Page<MyMockAttemptSummary>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  return apiFetch<Page<MyMockAttemptSummary>>(`${MY_MOCK_EXAMS}/attempts?${params}`);
}

/** Mirrors backend MyMockExamsUseCase.AttemptView. */
export interface MyMockAttempt {
  id: string;
  mockExamId: string;
  title: string;
  submitted: boolean;
  /** Left out once submitted. */
  paper?: QuizAttemptView;
}

export function getMyMockAttempt(id: string): Promise<MyMockAttempt> {
  return apiFetch<MyMockAttempt>(`${MY_MOCK_EXAMS}/attempts/${id}`);
}

/** The body for saving or submitting, for learners and visitors. */
export function mockAnswersBody(answers: AnswerCommand[]): string {
  return JSON.stringify({
    answers: answers.map(({ questionId, selectedOptionIds, textAnswer, interaction }) => ({
      questionId,
      selectedOptionIds,
      textAnswer,
      interaction: interaction && { response: interaction.response },
    })),
  });
}

export function saveMyMockAnswers(id: string, answers: AnswerCommand[]): Promise<AttemptClockView> {
  return apiFetch<AttemptClockView>(`${MY_MOCK_EXAMS}/attempts/${id}/answers`, {
    method: "PUT",
    body: mockAnswersBody(answers),
  });
}

export function submitMyMock(id: string, answers: AnswerCommand[]): Promise<void> {
  return apiFetch<void>(`${MY_MOCK_EXAMS}/attempts/${id}/submit`, {
    method: "POST",
    body: mockAnswersBody(answers),
  });
}

/** Mirrors backend MyMockExamsUseCase.ReviewView. */
export interface MyMockReview extends QuizReviewView {
  autoSubmitted: boolean;
  /** Weakest first. */
  topics: MyTopicScore[];
}

/** Mirrors backend MyMockExamsUseCase.TopicScoreView. */
export interface MyTopicScore {
  /** With `name`, left out for the questions that have no topic, taken together. */
  topicId?: string;
  name?: string;
  correct: number;
  total: number;
  percent: number;
  struggling: boolean;
}

/** The exams the learner has submitted an attempt in, even if they no longer have access. */
export function listMyAttemptedExams(): Promise<MyMockExamsExam[]> {
  return apiFetch<MyMockExamsExam[]>(`${MY_MOCK_EXAMS}/topics/exams`);
}

/** Over the last 10 submitted attempts, weakest first. */
export function listMyTopicScores(examId: string, subjectId: string): Promise<MyTopicScore[]> {
  const params = new URLSearchParams({ examId, subjectId });
  return apiFetch<MyTopicScore[]>(`${MY_MOCK_EXAMS}/topics?${params}`);
}

/** Mirrors backend MyMockExamsUseCase.FailedQuestionView. */
export interface MyFailedQuestion {
  attemptId: string;
  title: string;
  submittedAt: string;
  question: ReviewQuestionView;
}

/** Mirrors backend MyMockExamsUseCase.FailedQuestionsView. */
export interface MyFailedQuestions {
  topicName: string;
  questions: Page<MyFailedQuestion>;
  stimuli: PublicStimulusView[];
}

/** From the same attempts as {@link listMyTopicScores}, each question once, the latest attempt first. */
export function listMyFailedQuestions(
  topicId: string,
  examId: string,
  subjectId: string,
  page = 0,
  size = 20,
): Promise<MyFailedQuestions> {
  const params = new URLSearchParams({
    examId,
    subjectId,
    page: String(page),
    size: String(size),
  });
  return apiFetch<MyFailedQuestions>(`${MY_MOCK_EXAMS}/topics/${topicId}/failed?${params}`);
}

/** 404 until submitted. */
export function getMyMockReview(id: string): Promise<MyMockReview> {
  return apiFetch<MyMockReview>(`${MY_MOCK_EXAMS}/attempts/${id}/review`);
}

/** The `useObjectUrl` key for {@link downloadMyMockImage}. */
export function myMockImagePath(attemptId: string, fileId: string): string {
  return `${MY_MOCK_EXAMS}/attempts/${attemptId}/images/${fileId}`;
}

export function downloadMyMockImage(path: string): Promise<Blob> {
  return apiFetchBlob(path);
}

/** The `useMediaStreamUrl` key for {@link getMyMockVideoUrl}. */
export function myMockVideoPath(attemptId: string, questionId: string): string {
  return `${MY_MOCK_EXAMS}/attempts/${attemptId}/questions/${questionId}/video`;
}

export function getMyMockVideoUrl(path: string): Promise<MediaStreamUrlView> {
  return apiFetch<MediaStreamUrlView>(path);
}
