import { apiFetch, apiUrl } from "@/api/client";
import type { QuizThemeStyle } from "@/api/quizThemes";
import type {
  InteractionConfig,
  InteractionResponse,
  PartFeedback,
  QuestionType,
  ScoringMode,
  StimulusKind,
} from "@/api/takeHomeQuizzes";

/** An interactive question's answer-free, shuffled shape - the type's own player view (interaction-quiz.md §10.1). */
export type PlayerConfig = object;

/**
 * The unauthenticated take-home quiz surface (Phase 20D) - mirrors backend
 * `takehomequiz.application.port.in.TakeTakeHomeQuizUseCase`. Deliberately
 * distinct types from `api/takeHomeQuizzes.ts`'s staff-facing
 * `TakeHomeQuizQuestionView`/`TakeHomeQuizOptionView` - those carry
 * `correct`/answer-key text for the builder, which must never reach this
 * anonymous surface's network tab.
 */
export type AttemptState = "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED";
export type QuizAvailability = "SCHEDULED" | "OPEN" | "CLOSED";

export interface PublicOptionView {
  id: string;
  position: number;
  /** Sanitized HTML, the same contract as `PublicQuestionView.prompt` (Phase 20J: including images). */
  label: string;
}

export interface PublicQuestionView {
  id: string;
  position: number;
  questionType: QuestionType;
  /** Sanitized HTML - see backend `takehomequiz.domain.QuizRichText`. Render with `RichContent`, never as plain text. */
  prompt: string;
  points: number;
  options: PublicOptionView[];
  /** An interactive question's player view - absent for the original three types. */
  playerConfig?: PlayerConfig | null;
  /** The shared passage this question belongs to (Phase 20L) - null for a standalone question. */
  stimulusId?: string | null;
}

/**
 * Mirrors backend `TakeTakeHomeQuizUseCase.PublicStimulusView` - a shared reading passage or group
 * instruction (Phase 20L). Display content only, nothing answer-bearing.
 */
export interface PublicStimulusView {
  id: string;
  kind: StimulusKind;
  title: string | null;
  /** Sanitized HTML - render with `RichContent`. */
  body: string;
  paragraphLabels: boolean;
}

export interface PublicAnswerView {
  selectedOptionIds: string[];
  textAnswer: string | null;
  /** An interactive question's saved answer. */
  interaction?: InteractionResponse | null;
}

/** Mirrors backend `TakeTakeHomeQuizUseCase.QuizInterstitialView` - shown before Start is pressed. */
export interface QuizInterstitialView {
  schoolName: string;
  schoolLogoDataUri: string | null;
  quizTitle: string;
  subjectName: string;
  className: string;
  teacherName: string;
  studentFirstName: string;
  questionCount: number;
  totalPoints: number;
  timed: boolean;
  durationMinutes: number | null;
  closesAt: string;
  availability: QuizAvailability | null;
  attemptState: AttemptState;
  /** True only once the quiz's own `revealResultsOnSubmit` is on and this caller has already submitted - see `getTakeHomeQuizReview`. */
  revealResults: boolean;
  serverTime: string;
  /** The quiz's look - null for the plain one. */
  theme?: QuizThemeStyle | null;
  /** The timer pauses while the student is away - absent from an older server. */
  pauseTimerOnLeave?: boolean;
}

/** Mirrors backend `TakeTakeHomeQuizUseCase.QuizAttemptView` - returned by Start/resume/autosave. */
export interface QuizAttemptView {
  questions: PublicQuestionView[];
  answers: Record<string, PublicAnswerView>;
  deadlineAt: string | null;
  serverTime: string;
  /** Every passage the questions link to - absent from an older server. */
  stimuli?: PublicStimulusView[];
  /**
   * The attempt's clock stops while the student is away (closed page, backgrounded phone, lost
   * connection), so the runner heartbeats and re-reads `deadlineAt` when it comes back.
   */
  pauseTimerOnLeave?: boolean;
}

/** Mirrors backend `TakeTakeHomeQuizUseCase.AttemptClockView` - what a heartbeat or a pause returns. */
export interface AttemptClockView {
  deadlineAt: string | null;
  serverTime: string;
}

export interface AnswerCommand {
  questionId: string;
  selectedOptionIds: string[];
  textAnswer: string | null;
  /** An interactive question's answer, tagged with the type it answers. */
  interaction?: { type: QuestionType; response: InteractionResponse } | null;
}

export interface SubmitConfirmationView {
  alreadySubmitted: boolean;
  /** True only when the quiz's own `revealResultsOnSubmit` is on - see `getTakeHomeQuizReview`. */
  revealResults: boolean;
  serverTime: string;
}

/**
 * A student's own score and per-question review, answer key included (Phase 20K) - deliberately a
 * distinct shape from `PublicQuestionView`/`PublicOptionView`, which stay answer-key-free for the
 * pre-submit taking flow. Only ever fetchable once `revealResults` is true on the interstitial or
 * the submit confirmation.
 */
export interface ReviewOptionView {
  id: string;
  position: number;
  /** Sanitized HTML, the same contract as `PublicOptionView.label`. */
  label: string;
  correct: boolean;
}

export interface ReviewQuestionView {
  id: string;
  position: number;
  questionType: QuestionType;
  /** Sanitized HTML - see backend `takehomequiz.domain.QuizRichText`. Render with `RichContent`, never as plain text. */
  prompt: string;
  points: number;
  options: ReviewOptionView[];
  /** Correct answer text for a FILL_IN_THE_GAP question - empty for a choice question. */
  acceptedAnswers: string[];
  selectedOptionIds: string[];
  textAnswer: string | null;
  awardedPoints: number | null;
  correct: boolean | null;
  /** An interactive question's config (answer included), the student's own response, and the per-part feedback frozen at submit. */
  interaction?: InteractionConfig | null;
  scoring?: ScoringMode | null;
  response?: InteractionResponse | null;
  parts?: PartFeedback[];
  stimulusId?: string | null;
  /** Mock exams only - see `QuizReviewQuestion`. */
  explanation?: string | null;
  hasExplanationVideo?: boolean;
}

/** Mirrors backend `TakeTakeHomeQuizUseCase.QuizReviewView`. `score` is the attempt's effective score - a later teacher adjustment is reflected here too. */
export interface QuizReviewView {
  score: number;
  totalPoints: number;
  questions: ReviewQuestionView[];
  /** The quiz's look - null for the plain one. */
  theme?: QuizThemeStyle | null;
  stimuli?: PublicStimulusView[];
}

function base(token: string): string {
  return `/api/v1/public/take-home-quiz/${encodeURIComponent(token)}`;
}

/**
 * The `<img src>` for one image embedded in a question's sanitized `prompt`
 * or option `label` HTML (Phase 20J) - mirrors backend
 * `PublicTakeHomeQuizController.questionImage`. No fetch wrapper needed: the
 * endpoint takes no Authorization header (this is the anonymous surface)
 * and is safe to reference directly, browser-cached per its own
 * `Cache-Control` response header.
 */
export function publicQuestionImageUrl(token: string, fileId: string): string {
  return apiUrl(`${base(token)}/images/${encodeURIComponent(fileId)}`);
}

export function resolveTakeHomeQuiz(token: string): Promise<QuizInterstitialView> {
  return apiFetch<QuizInterstitialView>(base(token), { authenticated: false });
}

export function startTakeHomeQuiz(token: string): Promise<QuizAttemptView> {
  return apiFetch<QuizAttemptView>(`${base(token)}/start`, { method: "POST", authenticated: false });
}

export function resumeTakeHomeQuizAttempt(token: string): Promise<QuizAttemptView> {
  return apiFetch<QuizAttemptView>(`${base(token)}/attempt`, { authenticated: false });
}

export function saveTakeHomeQuizAnswers(token: string, answers: AnswerCommand[]): Promise<QuizAttemptView> {
  return apiFetch<QuizAttemptView>(`${base(token)}/answers`, {
    method: "PUT",
    authenticated: false,
    body: JSON.stringify({ answers }),
  });
}

/** Keeps a pause-on-leave attempt's clock running - the open runner calls it every 30s. */
export function heartbeatTakeHomeQuiz(token: string): Promise<AttemptClockView> {
  return apiFetch<AttemptClockView>(`${base(token)}/heartbeat`, { method: "POST", authenticated: false });
}

/** Stops a pause-on-leave attempt's clock - sent with `keepalive` as the page goes away. */
export function pauseTakeHomeQuiz(token: string): Promise<AttemptClockView> {
  return apiFetch<AttemptClockView>(`${base(token)}/pause`, {
    method: "POST",
    authenticated: false,
    keepalive: true,
  });
}

/** `answers` is everything on screen - saved with the submit itself, so a last edit is never lost to a skipped autosave. */
export function submitTakeHomeQuiz(token: string, answers: AnswerCommand[]): Promise<SubmitConfirmationView> {
  return apiFetch<SubmitConfirmationView>(`${base(token)}/submit`, {
    method: "POST",
    authenticated: false,
    body: JSON.stringify({ answers }),
  });
}

/** The caller's own score and per-question review - 404s (the identical shape every other failure on this surface produces) unless `revealResults` is true. */
export function getTakeHomeQuizReview(token: string): Promise<QuizReviewView> {
  return apiFetch<QuizReviewView>(`${base(token)}/review`, { authenticated: false });
}
