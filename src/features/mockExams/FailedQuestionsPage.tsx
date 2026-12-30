import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  getMyMockVideoUrl,
  listMyFailedQuestions,
  type MyFailedQuestion,
  type MyFailedQuestions,
  myMockVideoPath,
} from "@/api/mockExams";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { QuizReview } from "@/features/takeHomeQuizzes/components/QuizReview";
import { formatInstant } from "@/utils/date";
import { ExplanationVideo } from "./components/ExplanationVideo";
import { MockExamImage } from "./components/MockExamImage";
import { myTopicsPath } from "./learnerLinks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; data: MyFailedQuestions }
  | { kind: "error"; message: string };

/** The questions of one topic the learner got wrong lately, with their answers and explanations. */
export function FailedQuestionsPage() {
  const { topicId = "" } = useParams<{ topicId: string }>();
  const [params] = useSearchParams();
  const examId = params.get("exam") ?? "";
  const subjectId = params.get("subject") ?? "";
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listMyFailedQuestions(topicId, examId, subjectId, pageIndex)
      .then((data) => {
        if (!cancelled) setState({ kind: "loaded", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load these questions"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [topicId, examId, subjectId, pageIndex, reloadToken]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={state.kind === "loaded" ? state.data.topicName : "Failed questions"}
        description="Questions you got wrong in your last 10 submitted mock exams."
        backTo={myTopicsPath(examId, subjectId)}
        backLabel="My topics"
      />
      {state.kind === "loading" && <Skeleton className="h-64 w-full" />}
      {state.kind === "error" && (
        <ErrorState
          message={state.message}
          onRetry={() => {
            setState({ kind: "loading" });
            setReloadToken((token) => token + 1);
          }}
        />
      )}
      {state.kind === "loaded" && (
        <>
          {state.data.questions.totalElements === 0 && (
            <EmptyState title="No failed questions on this topic" />
          )}
          {byAttempt(state.data.questions.content).map((failed) => (
            <Card key={failed[0].attemptId} className="space-y-4">
              <div>
                <h2 className="break-words font-display text-lg font-medium text-slate-900">
                  {failed[0].title}
                </h2>
                <p className="text-sm text-slate-500">{formatInstant(failed[0].submittedAt)}</p>
              </div>
              <QuizReview
                questions={failed.map(({ question }) => question)}
                stimuli={state.data.stimuli}
                perspective="self"
                renderImage={(fileId, alt) => (
                  <MockExamImage
                    attemptId={failed[0].attemptId}
                    fileId={fileId}
                    alt={alt}
                    size="prompt"
                  />
                )}
                renderExplanationVideo={(questionId) => (
                  <ExplanationVideo
                    source={myMockVideoPath(failed[0].attemptId, questionId)}
                    fetchUrl={getMyMockVideoUrl}
                  />
                )}
              />
            </Card>
          ))}
          <Pagination page={state.data.questions} onPageChange={setPageIndex} />
        </>
      )}
    </div>
  );
}

/** One group per attempt, in the order given: an attempt's questions come together. */
function byAttempt(questions: MyFailedQuestion[]): MyFailedQuestion[][] {
  const groups = new Map<string, MyFailedQuestion[]>();
  for (const failed of questions) {
    groups.set(failed.attemptId, [...(groups.get(failed.attemptId) ?? []), failed]);
  }
  return [...groups.values()];
}
