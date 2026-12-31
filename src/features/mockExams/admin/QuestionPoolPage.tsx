import { ClipboardList } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import { listExams, type MockExamCatalogExam } from "@/api/mockExams";
import { useAdminCan } from "@/auth/useAdminCan";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { MocksPanel } from "./components/MocksPanel";
import { PassagesPanel } from "./components/PassagesPanel";
import { QuestionsPanel } from "./components/QuestionsPanel";
import type { PoolTab } from "./poolLinks";

const TABS: { value: PoolTab; label: string }[] = [
  { value: "questions", label: "Questions" },
  { value: "passages", label: "Passages" },
  { value: "mocks", label: "Mocks" },
];

type State =
  | { kind: "loading" }
  | { kind: "loaded"; exams: MockExamCatalogExam[] }
  | { kind: "error"; message: string };

/** KDLMS's own questions, passages and mock exams, one exam and subject at a time. The choice lives in the URL. */
export function QuestionPoolPage() {
  const adminCan = useAdminCan();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listExams()
      .then((exams) => {
        if (!cancelled) setState({ kind: "loaded", exams });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({ kind: "error", message: getErrorMessage(caught, "Failed to load the exams") });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const exams = state.kind === "loaded" ? state.exams : [];
  const exam = exams.find(({ id }) => id === params.get("exam"));
  const subject = exam?.subjects.find(({ id }) => id === params.get("subject"));
  const tab = TABS.find(({ value }) => value === params.get("tab"))?.value ?? "questions";

  function show(examId: string, subjectId: string, nextTab: PoolTab) {
    const next = new URLSearchParams();
    if (examId) next.set("exam", examId);
    if (subjectId) next.set("subject", subjectId);
    if (nextTab !== "questions") next.set("tab", nextTab);
    setParams(next, { replace: true });
  }

  /** Keeps the subject when the new exam covers it too. */
  function chooseExam(examId: string) {
    const kept = exams
      .find(({ id }) => id === examId)
      ?.subjects.find(({ id }) => id === subject?.id);
    show(examId, kept?.id ?? "", tab);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mock Exams"
        description="Mock exams and the questions they are drawn from, kept by exam and subject."
        actions={
          adminCan("MOCK_EXAM_PACKAGE_VIEW") && (
            <Button variant="secondary" onClick={() => void navigate("/admin/mock-exams/packages")}>
              Packages
            </Button>
          )
        }
      />
      {state.kind === "loading" && <Skeleton className="h-16 w-full max-w-2xl" />}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && (
        <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
          <FormField label="Exam" htmlFor="pool-exam">
            <Select
              id="pool-exam"
              value={exam?.id ?? ""}
              onChange={(event) => chooseExam(event.target.value)}
            >
              <option value="">Choose an exam…</option>
              {exams.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Subject" htmlFor="pool-subject">
            <Select
              id="pool-subject"
              value={subject?.id ?? ""}
              disabled={!exam}
              onChange={(event) => show(exam?.id ?? "", event.target.value, tab)}
            >
              <option value="">Choose a subject…</option>
              {exam?.subjects.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
      )}
      {state.kind === "loaded" && !(exam && subject) && (
        <EmptyState
          icon={ClipboardList}
          title="Choose an exam and a subject"
          description="Exams, and the subjects each one covers, are set in Subjects & Exams."
        />
      )}
      {exam && subject && (
        <>
          <Tabs
            ariaLabel="Question pool"
            value={tab}
            onChange={(next) => show(exam.id, subject.id, next)}
            items={TABS}
          />
          {tab === "questions" && (
            <QuestionsPanel
              key={`${exam.id}/${subject.id}`}
              examId={exam.id}
              subjectId={subject.id}
            />
          )}
          {tab === "passages" && (
            <PassagesPanel
              key={`${exam.id}/${subject.id}`}
              examId={exam.id}
              subjectId={subject.id}
            />
          )}
          {tab === "mocks" && (
            <MocksPanel key={`${exam.id}/${subject.id}`} examId={exam.id} subjectId={subject.id} />
          )}
        </>
      )}
    </div>
  );
}
