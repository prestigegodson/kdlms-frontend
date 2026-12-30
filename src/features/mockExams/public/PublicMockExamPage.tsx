import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router";
import { ApiError, getErrorMessage } from "@/api/client";
import type { MyMockAttempt } from "@/api/mockExams";
import type { QuizAttemptView } from "@/api/publicTakeHomeQuiz";
import {
  getGuestMockAttempt,
  getGuestMockResult,
  getPublicMock,
  type GuestMockResult,
  guestMockImageUrl,
  type PublicMockDetail,
  saveGuestMockAnswers,
  startGuestMock,
  submitGuestMock,
} from "@/api/publicMockExams";
import { can } from "@/auth/permissions";
import { PublicHeader } from "@/components/PublicHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { TurnstileWidget } from "@/features/auth/TurnstileWidget";
import { QuizRunner } from "@/features/takeHomeQuizzes/runner/QuizRunner";
import { QUIZ_IMAGE_SIZE_CLASS } from "@/features/takeHomeQuizzes/runner/quizImageSizes";
import type { QuizTransport } from "@/features/takeHomeQuizzes/runner/quizTransport";
import { hasPassages } from "@/features/takeHomeQuizzes/runner/stimulusGroups";
import { useAuthStore } from "@/stores/authStore";
import { ExamLogo } from "../components/ExamLogo";
import { TopicScoresTable } from "../components/TopicScoresTable";
import { learnerMockPath } from "../learnerLinks";

type State =
  | { kind: "loading" }
  | { kind: "details"; mock: PublicMockDetail }
  | { kind: "taking"; token: string; title: string; paper: QuizAttemptView }
  | { kind: "result"; title: string; result: GuestMockResult }
  | { kind: "error"; message: string };

const TOKEN_KEY_PREFIX = "kdlms.guestMock.";

/** Storage can be blocked or cleared - without it a reload just returns to the details. */
function readToken(mockId: string): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY_PREFIX + mockId);
  } catch {
    return null;
  }
}

function writeToken(mockId: string, token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY_PREFIX + mockId, token);
    else localStorage.removeItem(TOKEN_KEY_PREFIX + mockId);
  } catch {
    // Nothing to do: the attempt carries on in this tab.
  }
}

async function loadAttempt(token: string): Promise<State> {
  const { title, paper }: MyMockAttempt = await getGuestMockAttempt(token);
  return paper
    ? { kind: "taking", token, title, paper }
    : { kind: "result", title, result: await getGuestMockResult(token) };
}

async function load(mockId: string): Promise<State> {
  const token = readToken(mockId);
  if (token) {
    try {
      return await loadAttempt(token);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
      // The server deletes old attempts, so this browser can start afresh.
      writeToken(mockId, null);
    }
  }
  return { kind: "details", mock: await getPublicMock(mockId) };
}

/**
 * One mock exam, open to anyone. A free one can be taken here without an account: its token is kept in
 * `localStorage`, so coming back in this browser resumes it or shows the result.
 */
export function PublicMockExamPage({ mockId }: { mockId: string }) {
  const hydrated = useAuthStore((state) => state.hydrated);
  const learner = useAuthStore((state) => can.viewMockExams(state.user?.role));
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const guest = hydrated && !learner;

  useEffect(() => {
    if (!guest) return;
    let cancelled = false;
    load(mockId)
      .then((loaded) => {
        if (!cancelled) setState(loaded);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = getErrorMessage(error, "Failed to load this mock exam");
          setState({ kind: "error", message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [guest, mockId, reloadKey]);

  if (learner) return <Navigate to={learnerMockPath(mockId)} replace />;

  function reload() {
    setState({ kind: "loading" });
    setReloadKey((key) => key + 1);
  }

  const wide = state.kind === "taking" && hasPassages(state.paper);
  return (
    <div className="min-h-dvh bg-slate-50">
      {/* The runner has its own bars, so the page's header would only get in the way. */}
      {state.kind !== "taking" && <PublicHeader signInTo={learnerMockPath(mockId)} />}
      <main
        className={`mx-auto max-w-2xl space-y-4 px-4 py-6 ${wide ? "lg:max-w-6xl" : ""} ${state.kind === "taking" ? "pb-28" : ""}`}
      >
        {state.kind !== "taking" && (
          <Link
            to="/mock-exams"
            className="inline-flex min-h-11 items-center text-sm font-medium text-brand-500 hover:text-brand-600"
          >
            All mock exams
          </Link>
        )}
        {state.kind === "loading" && <Skeleton className="h-64 w-full" />}
        {state.kind === "error" && <ErrorState message={state.message} onRetry={reload} />}
        {state.kind === "details" && (
          <Details
            mock={state.mock}
            onStarted={(token) => {
              writeToken(mockId, token);
              setState({ kind: "loading" });
              loadAttempt(token)
                .then(setState)
                .catch((error: unknown) =>
                  setState({
                    kind: "error",
                    message: getErrorMessage(error, "Failed to load this mock exam"),
                  }),
                );
            }}
          />
        )}
        {state.kind === "taking" && (
          <>
            <h1 className="break-words font-display text-xl font-semibold text-slate-900">
              {state.title}
            </h1>
            <Paper
              token={state.token}
              paper={state.paper}
              onSubmitted={reload}
              // The answers are kept in this browser, so trying again picks them up.
              onError={(error) =>
                setState({
                  kind: "error",
                  message: getErrorMessage(error, "Failed to submit. Your answers are kept."),
                })
              }
            />
          </>
        )}
        {state.kind === "result" && (
          <Result
            mockId={mockId}
            title={state.title}
            result={state.result}
            onRetake={() => {
              writeToken(mockId, null);
              reload();
            }}
          />
        )}
      </main>
    </div>
  );
}

/** What the mock is like, then a way to start it, or to get an account when it isn't free. */
function Details({
  mock,
  onStarted,
}: {
  mock: PublicMockDetail;
  onStarted: (token: string) => void;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      onStarted((await startGuestMock(mock.id, captchaToken)).token);
    } catch (caught) {
      setError(getErrorMessage(caught, "Failed to start this mock exam"));
      // A captcha token is single-use, so a failed start needs a new one.
      setCaptchaToken(null);
      setCaptchaKey((key) => key + 1);
      setStarting(false);
    }
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-start">
        <ExamLogo examId={mock.examId} logoFileId={mock.examLogoFileId} className="mr-4" />
        <div className="min-w-0 flex-1">
          <h1 className="break-words font-display text-xl font-semibold text-slate-900">
            {mock.title}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {mock.examName} · {mock.subjectName}
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-slate-500">Questions</dt>
          <dd className="font-medium text-slate-900">{mock.questionCount}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Time</dt>
          <dd className="font-medium text-slate-900">
            {mock.durationMinutes} {mock.durationMinutes === 1 ? "minute" : "minutes"}
          </dd>
        </div>
      </dl>
      {mock.instructions && (
        <p className="whitespace-pre-line break-words text-sm text-slate-700">
          {mock.instructions}
        </p>
      )}
      {mock.free ? (
        <>
          <p className="text-sm text-slate-500">
            The clock keeps running if you leave. You can come back in this browser and carry on
            until the time is up.
          </p>
          {error && <Alert variant="error">{error}</Alert>}
          <TurnstileWidget
            key={captchaKey}
            onToken={setCaptchaToken}
            onAvailable={setCaptchaRequired}
          />
          <Button
            className="w-full"
            size="lg"
            loading={starting}
            disabled={captchaRequired && !captchaToken}
            onClick={() => void start()}
          >
            Start free test
          </Button>
        </>
      ) : (
        <>
          <Alert variant="info">
            You need an account and a package that includes {mock.examName} to take this mock exam.
          </Alert>
          <AccountLinks mockId={mock.id} />
        </>
      )}
    </Card>
  );
}

function AccountLinks({ mockId }: { mockId: string }) {
  const state = { from: { pathname: learnerMockPath(mockId), search: "" } };
  return (
    <p className="text-sm text-slate-500">
      <Link
        to="/mock-exams/signup"
        state={state}
        className="font-medium text-brand-500 hover:text-brand-600"
      >
        Create an account
      </Link>{" "}
      or{" "}
      <Link to="/login" state={state} className="font-medium text-brand-500 hover:text-brand-600">
        sign in
      </Link>
      .
    </p>
  );
}

function Paper({
  token,
  paper,
  onSubmitted,
  onError,
}: {
  token: string;
  paper: QuizAttemptView;
  onSubmitted: () => void;
  onError: (error: unknown) => void;
}) {
  const transport: QuizTransport = useMemo(
    () => ({
      bufferKey: `guestMock:${token}`,
      // Saving returns only the clock; the questions never change.
      saveAnswers: async (answers) => ({
        ...paper,
        ...(await saveGuestMockAnswers(token, answers)),
      }),
      submit: async (answers) => {
        await submitGuestMock(token, answers);
        return { alreadySubmitted: false, revealResults: true, serverTime: paper.serverTime };
      },
      renderQuestionImage: (fileId, alt, size) => (
        <img
          src={guestMockImageUrl(token, fileId)}
          alt={alt}
          loading="lazy"
          className={QUIZ_IMAGE_SIZE_CLASS[size]}
        />
      ),
    }),
    [token, paper],
  );
  return (
    <QuizRunner
      initialAttempt={paper}
      transport={transport}
      allowGaps
      noun="mock exam"
      onSubmitted={onSubmitted}
      onError={onError}
    />
  );
}

/** A visitor's score by topic. The answers need an account. */
function Result({
  mockId,
  title,
  result,
  onRetake,
}: {
  mockId: string;
  title: string;
  result: GuestMockResult;
  onRetake: () => void;
}) {
  return (
    <>
      <Card className="space-y-6">
        <div className="text-center">
          <h1 className="break-words font-display text-xl font-semibold text-slate-900">{title}</h1>
          <p className="mt-4 text-sm text-slate-500">Your score</p>
          <p className="font-display text-3xl font-semibold text-slate-900">
            {result.score}{" "}
            <span className="text-lg font-normal text-slate-500">/ {result.totalPoints}</span>
          </p>
          {result.autoSubmitted && (
            <p className="mt-2 text-sm text-slate-500">
              Your time ran out, so your saved answers were submitted.
            </p>
          )}
        </div>
        <TopicScoresTable topics={result.topics} />
        <Button variant="secondary" className="w-full" onClick={onRetake}>
          Take it again
        </Button>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-display text-lg font-medium text-slate-900">
          Want to see the answers?
        </h2>
        <p className="text-sm text-slate-700">
          Take this mock exam again with an account to see the correct answers and explanations, and
          to keep your results. This result isn't added to your account.
        </p>
        <AccountLinks mockId={mockId} />
      </Card>
    </>
  );
}
