import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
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
import { FormField } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";

type State<T> =
  { kind: "loading" } | { kind: "loaded"; data: T } | { kind: "error"; message: string };

/** The mocks of the exams the learner has paid for, one exam and subject at a time. The choice lives in the URL. */
export function MyMocksPanel({ onSeePackages }: { onSeePackages: () => void }) {
  const [params, setParams] = useSearchParams();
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
        action={<Button onClick={onSeePackages}>See packages</Button>}
      />
    );
  }

  const exam = state.data.find(({ id }) => id === params.get("exam")) ?? state.data[0];
  const subject = exam.subjects.find(({ id }) => id === params.get("subject")) ?? exam.subjects[0];

  function choose(examId: string, subjectId: string) {
    setParams({ exam: examId, subject: subjectId }, { replace: true });
  }

  return (
    <div className="space-y-6">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <FormField label="Exam" htmlFor="my-exam">
          <Select
            id="my-exam"
            value={exam.id}
            // Keeps the subject when the new exam has it too.
            onChange={(event) => choose(event.target.value, subject.id)}
          >
            {state.data.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Subject" htmlFor="my-subject">
          <Select
            id="my-subject"
            value={subject.id}
            onChange={(event) => choose(exam.id, event.target.value)}
          >
            {exam.subjects.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <MockList key={`${exam.id}/${subject.id}`} examId={exam.id} subjectId={subject.id} />
    </div>
  );
}

function MockList({ examId, subjectId }: { examId: string; subjectId: string }) {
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
              <Card className="h-full space-y-1 hover:border-brand-300">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 break-words font-display text-lg font-medium text-slate-900">
                    {mock.title}
                  </h2>
                  {mock.attemptId && <Badge variant="warning">In progress</Badge>}
                </div>
                <p className="text-sm text-slate-500">
                  {mock.questionCount} questions · {mock.durationMinutes} minutes
                </p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={state.data} onPageChange={setPageIndex} />
    </div>
  );
}
