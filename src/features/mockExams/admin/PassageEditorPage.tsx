import { type FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  createPassage,
  editPassage,
  getPassage,
  listExams,
  MAX_MOCK_EXAM_IMAGES,
  MAX_PASSAGE_TITLE,
} from "@/api/mockExams";
import { RichTextField } from "@/components/richText/RichTextField";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { pairName, poolLink } from "./poolLinks";

interface Loaded {
  examId: string;
  subjectId: string;
  pair?: string;
  title: string;
  body: string;
}

type State =
  { kind: "loading" } | { kind: "loaded"; passage: Loaded } | { kind: "error"; message: string };

/** Adds a passage to the exam and subject in the URL, or edits an existing one. */
export function PassageEditorPage() {
  const { passageId } = useParams();
  const [params] = useSearchParams();
  const examId = params.get("exam") ?? "";
  const subjectId = params.get("subject") ?? "";
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listExams(),
      passageId ? getPassage(passageId) : { examId, subjectId, title: "", body: "" },
    ])
      .then(([exams, passage]) => {
        if (cancelled) return;
        const pair = pairName(exams, passage.examId, passage.subjectId);
        setState(
          passageId || pair
            ? { kind: "loaded", passage: { ...passage, pair } }
            : { kind: "error", message: "Choose an exam and a subject it covers first." },
        );
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the passage"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [passageId, examId, subjectId]);

  const loaded = state.kind === "loaded" ? state.passage : null;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={passageId ? "Edit passage" : "Add passage"}
        description={loaded?.pair}
        backTo={
          loaded ? poolLink(loaded.examId, loaded.subjectId, "passages") : "/admin/mock-exams"
        }
        backLabel="Back to passages"
      />
      {state.kind === "loading" && <Skeleton className="h-64 w-full" />}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {loaded && <PassageForm key={passageId ?? "new"} passageId={passageId} initial={loaded} />}
    </div>
  );
}

function PassageForm({ passageId, initial }: { passageId?: string; initial: Loaded }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = poolLink(initial.examId, initial.subjectId, "passages");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    // An untouched editor holds "", which the server would refuse without saying what is missing.
    const text = body || "<p></p>";
    try {
      await (passageId
        ? editPassage(passageId, title.trim(), text)
        : createPassage(initial.examId, initial.subjectId, title.trim(), text));
      void navigate(list);
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the passage."));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card className="space-y-4">
        <FormField
          label="Title"
          htmlFor="passage-title"
          description="Used to pick the passage for a question."
        >
          <Input
            id="passage-title"
            required
            maxLength={MAX_PASSAGE_TITLE}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </FormField>
        <FormField label="Passage" htmlFor="passage-body">
          <RichTextField
            id="passage-body"
            value={body}
            onChange={setBody}
            allowImages
            allowTables
            maxImages={MAX_MOCK_EXAM_IMAGES}
            ariaLabel="Passage"
          />
        </FormField>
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
        <Button type="submit" loading={saving}>
          Save
        </Button>
      </div>
    </form>
  );
}
