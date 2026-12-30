import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  listMyExams,
  listMyMocks,
  type MyMockExamsExam,
  type MyMockSummary,
} from "@/api/mockExams";
import type { Page } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { ExamLogo } from "./ExamLogo";
import { ExamSubjectPicker } from "./ExamSubjectPicker";

type State<T> =
  { kind: "loading" } | { kind: "loaded"; data: T } | { kind: "error"; message: string };

/** The mocks of the exams the learner has paid for, one exam and subject at a time. */
export function MyMocksPanel({ onSeePackages }: { onSeePackages: () => void }) {
  const [state, setState] = useState<State<MyMockExamsExam[]>>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listMyExams()
      .then((data) => {
        if (!cancelled) setState({ kind: "loaded", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load your exams"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") return <Skeleton className="h-32 w-full max-w-2xl" />;
  if (state.kind === "error") return <Alert variant="error">{state.message}</Alert>;
  if (state.data.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No mock exams yet"
        description="Get a package to take the mock exams for the exams it includes."
        action={
          <div className="flex flex-col items-center gap-3">
            <Button onClick={onSeePackages}>See packages</Button>
            <Link
              to="/mock-exams?free=true"
              className="text-sm font-medium text-brand-500 hover:text-brand-600"
            >
              Try a free mock exam
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <ExamSubjectPicker exams={state.data}>
      {(examId, subjectId) => (
        <MockList
          key={`${examId}/${subjectId}`}
          examId={examId}
          subjectId={subjectId}
          logoFileId={state.data.find(({ id }) => id === examId)?.logoFileId}
        />
      )}
    </ExamSubjectPicker>
  );
}

function MockList({
  examId,
  subjectId,
  logoFileId,
}: {
  examId: string;
  subjectId: string;
  logoFileId?: string;
}) {
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State<Page<MyMockSummary>>>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listMyMocks(examId, subjectId, pageIndex)
      .then((data) => {
        if (!cancelled) setState({ kind: "loaded", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the mock exams"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [examId, subjectId, pageIndex]);

  if (state.kind === "loading") return <Skeleton className="h-32 w-full max-w-md" />;
  if (state.kind === "error") return <Alert variant="error">{state.message}</Alert>;
  if (state.data.totalElements === 0) {
    return <EmptyState icon={GraduationCap} title="No mock exams for this subject yet" />;
  }
  return (
    <div className="space-y-4">
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {state.data.content.map((mock) => (
          <li key={mock.id}>
            <Link to={`/learner/mock-exams/${mock.id}`} className="block h-full">
              <Card className="flex h-full items-start hover:border-brand-300">
                <ExamLogo examId={examId} logoFileId={logoFileId} className="mr-4" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="min-w-0 break-words font-display text-lg font-medium text-slate-900">
                      {mock.title}
                    </h2>
                    {mock.attemptId && <Badge variant="warning">In progress</Badge>}
                  </div>
                  <p className="text-sm text-slate-500">
                    {mock.questionCount} questions · {mock.durationMinutes} minutes
                  </p>
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={state.data} onPageChange={setPageIndex} />
    </div>
  );
}
