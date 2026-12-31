import { ClipboardList, Plus } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  listQuestions,
  listTopics,
  type MockQuestionFilter,
  type MockQuestionStatus,
  type MockQuestionSummary,
  type MockQuestionType,
  reactivateQuestion,
  retireQuestion,
  type Topic,
} from "@/api/mockExams";
import type { Page } from "@/api/types";
import { useAdminCan } from "@/auth/useAdminCan";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { QUESTION_TYPE_LABELS } from "@/features/takeHomeQuizzes/editableQuestion";
import { duplicateQuestionLink, newQuestionLink, questionLink } from "../poolLinks";
import { MOCK_QUESTION_TYPES } from "../questionTypes";

// Lazy-loaded because the quiz player pulls in every question type.
const QuestionPreviewModal = lazy(() =>
  import("./QuestionPreviewModal").then((module) => ({ default: module.QuestionPreviewModal })),
);

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<MockQuestionSummary> }
  | { kind: "error"; message: string };

interface QuestionsPanelProps {
  examId: string;
  subjectId: string;
}

/** One exam and subject's questions, newest first. */
export function QuestionsPanel({ examId, subjectId }: QuestionsPanelProps) {
  const canManage = useAdminCan()("MOCK_EXAM_CONTENT_MANAGE");
  const navigate = useNavigate();
  const [filter, setFilter] = useState<MockQuestionFilter>({
    examId,
    subjectId,
    status: "ACTIVE",
    topicId: "",
    type: "",
    text: "",
  });
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [topics, setTopics] = useState<Topic[]>([]);
  const [retiring, setRetiring] = useState<MockQuestionSummary | null>(null);
  const [previewing, setPreviewing] = useState<MockQuestionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listTopics(examId, subjectId)
      .then((subject) => {
        if (!cancelled) setTopics(subject.topics);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(getErrorMessage(caught, "Failed to load the topics"));
      });
    return () => {
      cancelled = true;
    };
  }, [examId, subjectId]);

  useEffect(() => {
    let cancelled = false;
    listQuestions(filter, pageIndex)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the questions"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filter, pageIndex, reloadKey]);

  function narrow(change: Partial<MockQuestionFilter>) {
    setFilter({ ...filter, ...change });
    setPageIndex(0);
    setState({ kind: "loading" });
  }

  /** Reloads after a question left this list, stepping back if it was the last on its page. */
  function reloadWithout() {
    if (state.kind === "loaded" && state.page.content.length === 1 && pageIndex > 0) {
      setPageIndex(pageIndex - 1);
    }
    setRetiring(null);
    setError(null);
    setReloadKey((key) => key + 1);
  }

  async function reactivate(question: MockQuestionSummary) {
    setError(null);
    try {
      await reactivateQuestion(question.id);
      reloadWithout();
    } catch (caught) {
      setError(getErrorMessage(caught, "That action failed"));
    }
  }

  function actions(question: MockQuestionSummary): ActionMenuItem[] {
    const preview = { label: "Preview", onSelect: () => setPreviewing(question) };
    if (!canManage) return [preview];
    return [
      { label: "Edit", onSelect: () => void navigate(questionLink(question.id)) },
      preview,
      { label: "Duplicate", onSelect: () => void navigate(duplicateQuestionLink(question.id)) },
      question.status === "ACTIVE"
        ? { label: "Retire", onSelect: () => setRetiring(question) }
        : { label: "Reactivate", onSelect: () => void reactivate(question) },
    ];
  }

  const narrowed = filter.topicId !== "" || filter.type !== "" || filter.text !== "";

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={() => void navigate(newQuestionLink(examId, subjectId))}>
            <Plus className="h-4 w-4" aria-hidden /> Add question
          </Button>
        </div>
      )}
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label="Search" htmlFor="question-search">
          <SearchInput
            id="question-search"
            value={filter.text}
            onChange={(text) => narrow({ text })}
            placeholder="Words in the question"
          />
        </FormField>
        <FormField label="Topic" htmlFor="question-topic-filter">
          <Select
            id="question-topic-filter"
            value={filter.topicId}
            onChange={(event) => narrow({ topicId: event.target.value })}
          >
            <option value="">All topics</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
                {topic.status === "RETIRED" && " (retired)"}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Type" htmlFor="question-type-filter">
          <Select
            id="question-type-filter"
            value={filter.type}
            onChange={(event) => narrow({ type: event.target.value as MockQuestionType | "" })}
          >
            <option value="">All types</option>
            {MOCK_QUESTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {QUESTION_TYPE_LABELS[type]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Status" htmlFor="question-status-filter">
          <Select
            id="question-status-filter"
            value={filter.status}
            onChange={(event) => narrow({ status: event.target.value as MockQuestionStatus })}
          >
            <option value="ACTIVE">Active</option>
            <option value="RETIRED">Retired</option>
          </Select>
        </FormField>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={5} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.page.content.length === 0 && (
        <EmptyState
          icon={ClipboardList}
          title="No questions"
          description={
            narrowed
              ? "No question matches these filters."
              : `This exam and subject has no ${filter.status === "ACTIVE" ? "active" : "retired"} questions.`
          }
        />
      )}
      {state.kind === "loaded" && state.page.content.length > 0 && (
        <>
          <Card className="p-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Question</TableHeaderCell>
                  <TableHeaderCell>Type</TableHeaderCell>
                  <TableHeaderCell>Topic</TableHeaderCell>
                  <TableHeaderCell>Points</TableHeaderCell>
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.page.content.map((question) => {
                  const text = question.text || "Image only";
                  return (
                    <TableRow key={question.id}>
                      <TableCell label="Question">
                        {canManage ? (
                          <Link
                            to={questionLink(question.id)}
                            className="line-clamp-2 max-w-xl break-words font-medium text-slate-900 hover:underline"
                          >
                            {text}
                          </Link>
                        ) : (
                          <span className="line-clamp-2 max-w-xl break-words font-medium text-slate-900">
                            {text}
                          </span>
                        )}
                        {question.hasPassage && (
                          <span className="block text-xs text-slate-500">Uses a passage</span>
                        )}
                      </TableCell>
                      <TableCell label="Type">{QUESTION_TYPE_LABELS[question.type]}</TableCell>
                      <TableCell label="Topic">{question.topicName ?? "—"}</TableCell>
                      <TableCell label="Points">{question.points}</TableCell>
                      <TableCell label="Actions">
                        <ActionMenu items={actions(question)} ariaLabel={`Actions for ${text}`} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={state.page} onPageChange={setPageIndex} />
        </>
      )}

      {previewing && (
        <Suspense fallback={null}>
          <QuestionPreviewModal question={previewing.id} onClose={() => setPreviewing(null)} />
        </Suspense>
      )}
      {retiring && (
        <ConfirmDialog
          title="Retire this question?"
          message="It moves to the retired list. You can reactivate it later."
          confirmLabel="Retire"
          onConfirm={async () => {
            await retireQuestion(retiring.id);
            reloadWithout();
          }}
          onClose={() => setRetiring(null)}
        />
      )}
    </div>
  );
}
