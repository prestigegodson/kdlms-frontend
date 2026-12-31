import { BookOpen, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  addTopic,
  type ExamSubjectTopics,
  listExams,
  listTopics,
  MAX_TOPIC_NAME,
  type MockExamCatalogExam,
  reactivateTopic,
  renameTopic,
  retireTopic,
  type Topic,
  type TopicStatus,
} from "@/api/mockExams";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { useAdminCan } from "@/auth/useAdminCan";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { PageHeader } from "@/components/ui/PageHeader";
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
import { NameModal } from "@/features/creators/admin/NameModal";

type PageState =
  | { kind: "loading" }
  | { kind: "loaded"; exam: MockExamCatalogExam | undefined }
  | { kind: "error"; message: string };

/** The topics of each subject added to one exam. The chosen subject lives in the URL. */
export function ExamTopicsPage() {
  const { examId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<PageState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listExams()
      .then((exams) => {
        if (!cancelled) setState({ kind: "loaded", exam: exams.find(({ id }) => id === examId) });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({ kind: "error", message: getErrorMessage(caught, "Failed to load the exam") });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [examId]);

  const exam = state.kind === "loaded" ? state.exam : undefined;
  const subjects = exam?.subjectsSet ? exam.subjects : [];
  const subject = subjects.find(({ id }) => id === params.get("subject")) ?? subjects[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={exam ? `${exam.name} topics` : "Topics"}
        description="Each subject of this exam has its own topics."
        backTo="/admin/teaching-catalog"
        backLabel="Back to Subjects & Exams"
      />
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={2} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && !subject && (
        <EmptyState
          icon={BookOpen}
          title={exam ? "No subjects set" : "Exam not available"}
          description={
            exam
              ? "Set this exam's subjects in Subjects & Exams before adding topics."
              : "Only an active exam can have topics."
          }
        />
      )}
      {subject && (
        <>
          <FormField label="Subject" htmlFor="topics-subject" className="max-w-sm">
            <Select
              id="topics-subject"
              value={subject.id}
              onChange={(event) => setParams({ subject: event.target.value }, { replace: true })}
            >
              {subjects.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </FormField>
          <TopicsPanel key={`${examId}/${subject.id}`} examId={examId} subjectId={subject.id} />
        </>
      )}
    </div>
  );
}

type State =
  | { kind: "loading" }
  | { kind: "loaded"; subject: ExamSubjectTopics }
  | { kind: "error"; message: string };

type Dialog = { kind: "add" } | { kind: "rename" | "retire"; topic: Topic };

function TopicsPanel({ examId, subjectId }: { examId: string; subjectId: string }) {
  const canManage = useAdminCan()("MOCK_EXAM_CONTENT_MANAGE");
  const [state, setState] = useState<State>({ kind: "loading" });
  const [status, setStatus] = useState<TopicStatus>("ACTIVE");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listTopics(examId, subjectId)
      .then((subject) => {
        if (!cancelled) setState({ kind: "loaded", subject });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the topics"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [examId, subjectId, reloadKey]);

  function reload() {
    setDialog(null);
    setError(null);
    setReloadKey((key) => key + 1);
  }

  async function reactivate(topic: Topic) {
    setError(null);
    try {
      await reactivateTopic(topic.id);
      reload();
    } catch (caught) {
      setError(getErrorMessage(caught, "That action failed"));
    }
  }

  function actions(topic: Topic): ActionMenuItem[] {
    if (!canManage) return [];
    return [
      { label: "Rename", onSelect: () => setDialog({ kind: "rename", topic }) },
      topic.status === "ACTIVE"
        ? { label: "Retire", onSelect: () => setDialog({ kind: "retire", topic }) }
        : { label: "Reactivate", onSelect: () => void reactivate(topic) },
    ];
  }

  const loaded = state.kind === "loaded";
  const topics = loaded ? state.subject.topics.filter((topic) => topic.status === status) : [];

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={2} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {loaded && (
        <div className="flex items-center justify-between gap-3">
          <FormField
            label="Status"
            htmlFor="topic-status"
            className="w-40"
            labelClassName="sr-only"
          >
            <Select
              id="topic-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as TopicStatus)}
            >
              <option value="ACTIVE">Active</option>
              <option value="RETIRED">Retired</option>
            </Select>
          </FormField>
          {canManage && (
            <Button onClick={() => setDialog({ kind: "add" })}>
              <Plus className="h-4 w-4" aria-hidden /> Add topic
            </Button>
          )}
        </div>
      )}
      {loaded && topics.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="Nothing here"
          description={`No ${status === "ACTIVE" ? "active" : "retired"} topics.`}
        />
      )}
      {topics.length > 0 && (
        <Card className="p-0">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Name</TableHeaderCell>
                <TableHeaderCell>
                  <span className="sr-only">Actions</span>
                </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {topics.map((topic) => (
                <TableRow key={topic.id}>
                  <TableCell label="Name">
                    <span className="font-medium text-slate-900">{topic.name}</span>
                  </TableCell>
                  <TableCell label="Actions">
                    <ActionMenu items={actions(topic)} ariaLabel={`Actions for ${topic.name}`} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {dialog?.kind === "add" && (
        <NameModal
          title="Add topic"
          maxLength={MAX_TOPIC_NAME}
          onSave={(name) => addTopic(examId, subjectId, name)}
          onSaved={reload}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "rename" && (
        <NameModal
          title={`Rename ${dialog.topic.name}`}
          initialName={dialog.topic.name}
          maxLength={MAX_TOPIC_NAME}
          onSave={(name) => renameTopic(dialog.topic.id, name)}
          onSaved={reload}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "retire" && (
        <ConfirmDialog
          title={`Retire ${dialog.topic.name}?`}
          message="It moves to the retired list. You can reactivate it later."
          confirmLabel="Retire"
          onConfirm={async () => {
            await retireTopic(dialog.topic.id);
            reload();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
