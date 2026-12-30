import { ClipboardCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getErrorMessage } from "@/api/client";
import { listMyMockAttempts, type MyMockAttemptSummary } from "@/api/mockExams";
import type { Page } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { formatInstant } from "@/utils/date";
import { mockAttemptPath } from "../learnerLinks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<MyMockAttemptSummary> }
  | { kind: "error"; message: string };

/** Every mock exam the learner has taken, unfinished ones first. */
export function MyResultsPanel() {
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listMyMockAttempts(pageIndex)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load your results"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pageIndex]);

  if (state.kind === "loading") {
    return (
      <Card className="p-0">
        <TableSkeleton columns={4} />
      </Card>
    );
  }
  if (state.kind === "error") return <Alert variant="error">{state.message}</Alert>;
  if (state.page.totalElements === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No results yet"
        description="Mock exams you take will show up here."
      />
    );
  }
  return (
    <div className="space-y-4">
      <Card className="p-0">
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Mock exam</TableHeaderCell>
              <TableHeaderCell>Submitted</TableHeaderCell>
              <TableHeaderCell numeric>Score</TableHeaderCell>
              <TableHeaderCell>Answers</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {state.page.content.map((attempt) => (
              <TableRow key={attempt.id}>
                <TableCell label="Mock exam">
                  <div>
                    {attempt.title}
                    <span className="block text-xs text-slate-500">
                      {attempt.examName} · {attempt.subjectName}
                    </span>
                  </div>
                </TableCell>
                <TableCell label="Submitted">
                  {attempt.submittedAt ? (
                    <div>
                      {formatInstant(attempt.submittedAt)}
                      {attempt.autoSubmitted && (
                        <span className="block text-xs text-slate-500">Time ran out</span>
                      )}
                    </div>
                  ) : (
                    <Badge variant="warning">In progress</Badge>
                  )}
                </TableCell>
                <TableCell label="Score" numeric>
                  {attempt.score === undefined
                    ? "–"
                    : `${attempt.score}/${attempt.totalPoints} (${Math.round((attempt.score / attempt.totalPoints) * 100)}%)`}
                </TableCell>
                <TableCell label="Answers">
                  <Link
                    to={mockAttemptPath(attempt.id)}
                    aria-label={`${attempt.submittedAt ? "Review" : "Resume"} ${attempt.title}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {attempt.submittedAt ? "Review" : "Resume"}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <Pagination page={state.page} onPageChange={setPageIndex} />
    </div>
  );
}
