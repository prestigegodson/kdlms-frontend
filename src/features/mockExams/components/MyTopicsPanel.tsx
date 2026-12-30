import { Target } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  listMyAttemptedExams,
  listMyTopicScores,
  type MyMockExamsExam,
  type MyTopicScore,
} from "@/api/mockExams";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { failedQuestionsPath } from "../learnerLinks";
import { ExamSubjectPicker } from "./ExamSubjectPicker";
import { TopicScoresTable } from "./TopicScoresTable";

type State<T> =
  { kind: "loading" } | { kind: "loaded"; data: T } | { kind: "error"; message: string };

/** How the learner is doing on each topic of an exam and subject they have taken mocks in. */
export function MyTopicsPanel() {
  const [state, setState] = useState<State<MyMockExamsExam[]>>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listMyAttemptedExams()
      .then((data) => {
        if (!cancelled) setState({ kind: "loaded", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load your topics"),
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
        icon={Target}
        title="No topics yet"
        description="Submit a mock exam to see which topics to work on."
      />
    );
  }
  return (
    <ExamSubjectPicker exams={state.data}>
      {(examId, subjectId) => (
        <TopicReport key={`${examId}/${subjectId}`} examId={examId} subjectId={subjectId} />
      )}
    </ExamSubjectPicker>
  );
}

function TopicReport({ examId, subjectId }: { examId: string; subjectId: string }) {
  const [state, setState] = useState<State<MyTopicScore[]>>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listMyTopicScores(examId, subjectId)
      .then((data) => {
        if (!cancelled) setState({ kind: "loaded", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load your topics"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [examId, subjectId]);

  if (state.kind === "error") return <Alert variant="error">{state.message}</Alert>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        From your last 10 submitted mock exams, weakest first. You are struggling with a topic when
        you score under 50% on at least 3 questions. Unanswered questions count as wrong.
      </p>
      <Card className="p-0">
        {state.kind === "loading" ? (
          <TableSkeleton columns={5} />
        ) : (
          <TopicScoresTable
            topics={state.data}
            failedPath={(topicId) => failedQuestionsPath(topicId, examId, subjectId)}
          />
        )}
      </Card>
    </div>
  );
}
