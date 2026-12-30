import { type FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  createMock,
  editMock,
  getMock,
  getTopicAvailability,
  listExams,
  MAX_MOCK_INSTRUCTIONS,
  MAX_MOCK_MINUTES,
  MAX_MOCK_QUESTIONS,
  MAX_MOCK_TITLE,
  type MockExam,
  type TopicAvailability,
} from "@/api/mockExams";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { pairName, poolLink } from "./poolLinks";

interface Loaded {
  examId: string;
  subjectId: string;
  pair?: string;
  mock: MockExam | null;
  pool: TopicAvailability;
}

type State =
  { kind: "loading" } | { kind: "loaded"; editor: Loaded } | { kind: "error"; message: string };

/** Null when a new mock's exam and subject can't be used. */
async function loadEditor(
  mockId: string | undefined,
  newExamId: string,
  newSubjectId: string,
): Promise<Loaded | null> {
  const [exams, mock] = await Promise.all([listExams(), mockId ? getMock(mockId) : null]);
  const examId = mock?.examId ?? newExamId;
  const subjectId = mock?.subjectId ?? newSubjectId;
  const pair = pairName(exams, examId, subjectId);
  if (!mock && !pair) return null;
  return { examId, subjectId, pair, mock, pool: await getTopicAvailability(examId, subjectId) };
}

/** Adds a mock exam for the exam and subject in the URL, or edits an existing one. */
export function MockEditorPage() {
  const { mockId } = useParams();
  const [params] = useSearchParams();
  const examId = params.get("exam") ?? "";
  const subjectId = params.get("subject") ?? "";
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    loadEditor(mockId, examId, subjectId)
      .then((editor) => {
        if (cancelled) return;
        setState(
          editor
            ? { kind: "loaded", editor }
            : { kind: "error", message: "Choose an exam and a subject it covers first." },
        );
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the mock exam"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mockId, examId, subjectId]);

  const editor = state.kind === "loaded" ? state.editor : null;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={mockId ? "Edit mock exam" : "Add mock exam"}
        description={editor?.pair}
        backTo={editor ? poolLink(editor.examId, editor.subjectId, "mocks") : "/admin/mock-exams"}
        backLabel="Back to mock exams"
      />
      {state.kind === "loading" && <Skeleton className="h-64 w-full" />}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {editor && <MockForm key={mockId ?? "new"} editor={editor} />}
    </div>
  );
}

function MockForm({ editor }: { editor: Loaded }) {
  const { mock, pool } = editor;
  const navigate = useNavigate();
  const [title, setTitle] = useState(mock?.title ?? "");
  const [instructions, setInstructions] = useState(mock?.instructions ?? "");
  const [minutes, setMinutes] = useState(String(mock?.durationMinutes ?? 60));
  const [total, setTotal] = useState(String(mock?.questionCount ?? 40));
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries((mock?.topics ?? []).map((t) => [t.topicId, String(t.questionCount)])),
  );
  const [free, setFree] = useState(mock?.free ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = poolLink(editor.examId, editor.subjectId, "mocks");

  // A retired topic is offered only to a mock that already uses it.
  const topics = pool.topics.filter(
    ({ topicId, status }) =>
      status === "ACTIVE" || mock?.topics.some((topic) => topic.topicId === topicId),
  );
  const count = (topicId: string) => Number(counts[topicId]) || 0;
  const totalCount = Number(total) || 0;
  const fromTopics = topics.reduce((sum, { topicId }) => sum + count(topicId), 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const input = {
      title: title.trim(),
      instructions,
      durationMinutes: Number(minutes),
      questionCount: totalCount,
      topics: topics
        .map(({ topicId }) => ({ topicId, questionCount: count(topicId) }))
        .filter(({ questionCount }) => questionCount > 0),
      free,
    };
    try {
      await (mock ? editMock(mock.id, input) : createMock(editor.examId, editor.subjectId, input));
      void navigate(list);
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the mock exam."));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card className="space-y-4">
        <FormField label="Title" htmlFor="mock-title">
          <Input
            id="mock-title"
            required
            maxLength={MAX_MOCK_TITLE}
            placeholder="JAMB Physics Mock 1"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </FormField>
        <FormField label="Instructions (optional)" htmlFor="mock-instructions">
          <Textarea
            id="mock-instructions"
            rows={4}
            maxLength={MAX_MOCK_INSTRUCTIONS}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Time in minutes" htmlFor="mock-minutes">
            <Input
              id="mock-minutes"
              type="number"
              required
              min={1}
              max={MAX_MOCK_MINUTES}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
            />
          </FormField>
          <FormField
            label="Total questions"
            htmlFor="mock-total"
            error={totalCount > pool.total ? `Only ${pool.total} available` : undefined}
          >
            <Input
              id="mock-total"
              type="number"
              required
              min={1}
              max={MAX_MOCK_QUESTIONS}
              value={total}
              onChange={(event) => setTotal(event.target.value)}
            />
          </FormField>
        </div>
        <p className="text-sm text-slate-500">
          {pool.total} active {pool.total === 1 ? "question" : "questions"} available in this exam
          and subject.
        </p>
        <Switch
          label="Free"
          hint="Anyone can take it without a package or an account. Visitors without an account see their score, not the answers."
          checked={free}
          onChange={setFree}
        />
      </Card>
      <Card className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Questions by topic (optional)</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            The least number to take from each topic. The rest are drawn at random from all the
            questions, whatever their topic.
          </p>
        </div>
        {topics.length === 0 ? (
          <p className="text-sm text-slate-500">
            This subject has no topics, so every question is drawn at random.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {topics.map(({ topicId, name, status, available }) => {
              const short = count(topicId) > available;
              return (
                <li key={topicId} className="flex items-center justify-between gap-4 py-2">
                  <label htmlFor={`topic-${topicId}`} className="min-w-0 text-sm">
                    <span className="block break-words font-medium text-slate-900">
                      {name}
                      {status === "RETIRED" && " (retired)"}
                    </span>
                    <span className={short ? "text-red-600" : "text-slate-500"}>
                      {short ? `Only ${available} available` : `${available} available`}
                    </span>
                  </label>
                  <div className="w-24 shrink-0">
                    <Input
                      id={`topic-${topicId}`}
                      type="number"
                      min={0}
                      max={MAX_MOCK_QUESTIONS}
                      placeholder="0"
                      aria-invalid={short}
                      value={counts[topicId] ?? ""}
                      onChange={(event) => setCounts({ ...counts, [topicId]: event.target.value })}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p
          aria-live="polite"
          className={`text-sm ${fromTopics > totalCount ? "text-red-600" : "text-slate-700"}`}
        >
          {fromTopics > totalCount
            ? `The topics add up to ${fromTopics}, more than the total of ${totalCount}.`
            : `${fromTopics} from topics, ${totalCount - fromTopics} at random.`}
        </p>
      </Card>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={saving}
          onClick={() => void navigate(list)}
        >
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={fromTopics > totalCount}>
          Save
        </Button>
      </div>
    </form>
  );
}
