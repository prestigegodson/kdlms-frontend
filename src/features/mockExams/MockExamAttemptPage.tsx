import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  getMyMockAttempt,
  getMyMockReview,
  getMyMockVideoUrl,
  type MyMockAttempt,
  type MyMockReview,
  myMockVideoPath,
  saveMyMockAnswers,
  submitMyMock,
} from "@/api/mockExams";
import type { QuizAttemptView } from "@/api/publicTakeHomeQuiz";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { QuizResultReveal } from "@/features/takeHomeQuizzes/components/QuizResultReveal";
import { QuizRunner } from "@/features/takeHomeQuizzes/runner/QuizRunner";
import type { QuizTransport } from "@/features/takeHomeQuizzes/runner/quizTransport";
import { ExplanationVideo } from "./components/ExplanationVideo";
import { MockExamImage } from "./components/MockExamImage";
import { TopicScoresTable } from "./components/TopicScoresTable";
import { learnerMockExamsPath } from "./learnerLinks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; attempt: MyMockAttempt }
  | { kind: "error"; message: string };

/** One attempt at a mock exam: the paper until it is submitted, then the score and answers. */
export function MockExamAttemptPage() {
  const { attemptId = "" } = useParams<{ attemptId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getMyMockAttempt(attemptId)
      .then((attempt) => {
        if (!cancelled) setState({ kind: "loaded", attempt });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load this mock exam"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attemptId, reloadToken]);

  if (state.kind !== "loaded") {
    return (
      <div className="space-y-6">
        <PageHeader title="Mock exam" backTo={learnerMockExamsPath("results")} />
        {state.kind === "loading" ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <ErrorState
            message={state.message}
            onRetry={() => {
              setState({ kind: "loading" });
              setReloadToken((token) => token + 1);
            }}
          />
        )}
      </div>
    );
  }

  const { attempt } = state;
  if (!attempt.paper) return <AttemptResult attempt={attempt} />;
  return (
    <div className="space-y-4">
      <h1 className="font-display text-xl font-semibold text-slate-900">{attempt.title}</h1>
      <Paper
        attemptId={attempt.id}
        paper={attempt.paper}
        onSubmitted={() =>
          setState({ kind: "loaded", attempt: { ...attempt, submitted: true, paper: undefined } })
        }
        // The answers are kept in this browser, so trying again picks them up.
        onError={(caught) =>
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to submit. Your answers are kept."),
          })
        }
      />
    </div>
  );
}

function Paper({
  attemptId,
  paper,
  onSubmitted,
  onError,
}: {
  attemptId: string;
  paper: QuizAttemptView;
  onSubmitted: () => void;
  onError: (error: unknown) => void;
}) {
  const transport: QuizTransport = {
    bufferKey: `mock:${attemptId}`,
    // Saving returns only the clock; the questions never change.
    saveAnswers: async (answers) => ({
      ...paper,
      ...(await saveMyMockAnswers(attemptId, answers)),
    }),
    submit: async (answers) => {
      await submitMyMock(attemptId, answers);
      return { alreadySubmitted: false, revealResults: true, serverTime: paper.serverTime };
    },
    renderQuestionImage: (fileId, alt, size) => (
      <MockExamImage attemptId={attemptId} fileId={fileId} alt={alt} size={size} />
    ),
  };
  return (
    <QuizRunner
      initialAttempt={paper}
      transport={transport}
      dock="tabbar"
      allowGaps
      noun="mock exam"
      onSubmitted={onSubmitted}
      onError={onError}
    />
  );
}

function AttemptResult({ attempt }: { attempt: MyMockAttempt }) {
  const navigate = useNavigate();
  const [review, setReview] = useState<MyMockReview | null>(null);
  const load = useCallback(async () => {
    const loaded = await getMyMockReview(attempt.id);
    setReview(loaded);
    return loaded;
  }, [attempt.id]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={attempt.title}
        description={
          review?.autoSubmitted
            ? "Your time ran out, so your saved answers were submitted."
            : undefined
        }
        backTo={learnerMockExamsPath("results")}
        actions={
          <Button
            variant="secondary"
            onClick={() => void navigate(`/learner/mock-exams/${attempt.mockExamId}`)}
          >
            Take it again
          </Button>
        }
      />
      <Card>
        <QuizResultReveal
          load={load}
          summary={review && <TopicScoresTable topics={review.topics} />}
          renderImage={(fileId, alt) => (
            <MockExamImage attemptId={attempt.id} fileId={fileId} alt={alt} size="prompt" />
          )}
          renderExplanationVideo={(questionId) => (
            <ExplanationVideo
              source={myMockVideoPath(attempt.id, questionId)}
              fetchUrl={getMyMockVideoUrl}
            />
          )}
        />
      </Card>
    </div>
  );
}
