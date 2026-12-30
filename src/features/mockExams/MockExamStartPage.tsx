import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import { getMyMock, type MyMockDetail, startMyMock } from "@/api/mockExams";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { ExamLogo } from "./components/ExamLogo";
import { learnerMockExamsPath, mockAttemptPath } from "./learnerLinks";

type State =
  { kind: "loading" } | { kind: "loaded"; mock: MyMockDetail } | { kind: "error"; message: string };

/** What a mock exam is like, before the clock starts. */
export function MockExamStartPage() {
  const { mockId = "" } = useParams<{ mockId: string }>();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMyMock(mockId)
      .then((mock) => {
        if (!cancelled) setState({ kind: "loaded", mock });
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
  }, [mockId]);

  async function start() {
    setStarting(true);
    setStartError(null);
    try {
      const { attemptId } = await startMyMock(mockId);
      void navigate(mockAttemptPath(attemptId), { replace: true });
    } catch (caught) {
      setStartError(getErrorMessage(caught, "Failed to start this mock exam"));
      setStarting(false);
    }
  }

  if (state.kind !== "loaded") {
    return (
      <div className="space-y-6">
        <PageHeader title="Mock exam" backTo={learnerMockExamsPath()} />
        {state.kind === "loading" ? (
          <Skeleton className="h-48 w-full max-w-2xl" />
        ) : (
          <ErrorState message={state.message} />
        )}
      </div>
    );
  }

  const { mock } = state;
  return (
    <div className="space-y-6">
      <PageHeader
        title={mock.title}
        description={`${mock.examName} · ${mock.subjectName}`}
        backTo={learnerMockExamsPath()}
      />
      <Card className="max-w-2xl space-y-4">
        <ExamLogo examId={mock.examId} logoFileId={mock.examLogoFileId} />
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-slate-500">Questions</dt>
            <dd className="font-medium text-slate-900">{mock.questionCount}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Time</dt>
            <dd className="font-medium text-slate-900">{mock.durationMinutes} minutes</dd>
          </div>
        </dl>
        {mock.instructions && (
          <p className="whitespace-pre-line break-words text-sm text-slate-700">
            {mock.instructions}
          </p>
        )}
        <p className="text-sm text-slate-500">
          The clock keeps running if you leave. You can come back and carry on until the time is up.
        </p>
        {startError && <Alert variant="error">{startError}</Alert>}
        {mock.canStart ? (
          <Button className="w-full" size="lg" loading={starting} onClick={() => void start()}>
            {mock.attemptId ? "Resume mock exam" : "Start mock exam"}
          </Button>
        ) : (
          <div className="space-y-3">
            <Alert variant="info">You need a package that includes {mock.examName}.</Alert>
            <Button
              className="w-full"
              onClick={() => void navigate(learnerMockExamsPath("packages"))}
            >
              See packages
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
