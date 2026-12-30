import { type FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import { deleteFile } from "@/api/files";
import {
  createQuestion,
  editQuestion,
  getPassage,
  getQuestion,
  listExams,
  listPassages,
  listTopics,
  MAX_MOCK_EXAM_IMAGES,
  type MockQuestion,
  type MockQuestionInput,
  type MockQuestionType,
} from "@/api/mockExams";
import { RichTextField } from "@/components/richText/RichTextField";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { ChoiceOptionsField } from "@/features/takeHomeQuizzes/components/ChoiceOptionsField";
import {
  blankQuestion,
  type EditableQuestion,
  QUESTION_TYPE_LABELS,
  toQuestionCommand,
} from "@/features/takeHomeQuizzes/editableQuestion";
import { pluginFor } from "@/features/takeHomeQuizzes/interactions/registry";
import { AcceptedAnswersField } from "../interactions/shared/AcceptedAnswersField";
import { ExplanationVideoField } from "./components/ExplanationVideoField";
import { QuestionPreviewModal } from "./components/QuestionPreviewModal";
import { toEditable } from "./editableMockQuestion";
import { pairName, poolLink } from "./poolLinks";
import { MOCK_QUESTION_TYPES } from "./questionTypes";

/** The most the server returns at once. An older passage is still reached from the passage list. */
const PASSAGE_CHOICES = 200;

interface Choice {
  id: string;
  name: string;
}

interface Loaded {
  examId: string;
  subjectId: string;
  pair?: string;
  question: EditableQuestion;
  topicId: string;
  passageId: string;
  explanation: string;
  videoFileId: string | null;
  /** True for a copy of a question whose video stays with the original. */
  videoNotCopied: boolean;
  topics: Choice[];
  passages: Choice[];
}

type State =
  { kind: "loading" } | { kind: "loaded"; editor: Loaded } | { kind: "error"; message: string };

function toInput(
  question: EditableQuestion,
  topicId: string,
  passageId: string,
  explanation: string,
  explanationVideoFileId: string | null,
): MockQuestionInput {
  const command = toQuestionCommand(question);
  return {
    topicId: topicId || null,
    passageId: passageId || null,
    type: question.questionType as MockQuestionType,
    // An untouched editor holds "", which the server would refuse without saying what is missing.
    prompt: command.prompt || "<p></p>",
    points: command.points,
    options: command.options,
    acceptedAnswers: command.answerKeys.map((key) => key.expectedAnswer),
    interaction: command.interaction ?? undefined,
    explanation,
    explanationVideoFileId,
  };
}

/** Puts a question's own topic or passage first when it isn't among those offered. */
function withCurrent(choices: Choice[], current: Choice | null): Choice[] {
  return !current || choices.some(({ id }) => id === current.id) ? choices : [current, ...choices];
}

/** A copy's options are new, so the server gives them their own ids. */
function toCopy(question: MockQuestion): EditableQuestion {
  const copy = toEditable(question);
  return {
    ...copy,
    id: null,
    options: copy.options.map((option) => ({ ...option, id: null })),
    explanationVideoFileId: null,
  };
}

/** Null when a new question's exam and subject can't be used. */
async function loadEditor(
  questionId: string | undefined,
  newExamId: string,
  newSubjectId: string,
  newPassageId: string,
  copiedId: string,
): Promise<Loaded | null> {
  const sourceId = questionId ?? copiedId;
  const [exams, source] = await Promise.all([listExams(), sourceId ? getQuestion(sourceId) : null]);
  const saved = questionId ? source : null;
  const examId = source?.examId ?? newExamId;
  const subjectId = source?.subjectId ?? newSubjectId;
  const pair = pairName(exams, examId, subjectId);
  if (!saved && !pair) return null;

  const passageId = source ? (source.passageId ?? "") : newPassageId;
  const [topics, passages, newPassage] = await Promise.all([
    // The topics of a subject the exam no longer covers can't be listed, but its questions can still be corrected.
    pair ? listTopics(examId, subjectId).then((subject) => subject.topics) : [],
    listPassages(examId, subjectId, 0, PASSAGE_CHOICES),
    newPassageId && !source ? getPassage(newPassageId) : null,
  ]);
  const passageTitle = source?.passageTitle ?? newPassage?.title ?? "";
  const activeTopics = topics.filter((topic) => topic.status === "ACTIVE");
  // A new question can't have a retired topic, so a copy doesn't keep one.
  const copiedTopicId = activeTopics.find((topic) => topic.id === source?.topicId)?.id;
  return {
    examId,
    subjectId,
    pair,
    question: saved ? toEditable(saved) : source ? toCopy(source) : blankQuestion(),
    topicId: (saved ? saved.topicId : copiedTopicId) ?? "",
    passageId,
    explanation: source?.explanation ?? "",
    videoFileId: saved?.explanationVideoFileId ?? null,
    videoNotCopied: !saved && Boolean(source?.explanationVideoFileId),
    topics: withCurrent(
      activeTopics,
      saved?.topicId
        ? { id: saved.topicId, name: `${saved.topicName ?? "Topic"}${pair ? " (retired)" : ""}` }
        : null,
    ),
    passages: withCurrent(
      passages.content.map(({ id, title }) => ({ id, name: title })),
      passageId ? { id: passageId, name: passageTitle } : null,
    ),
  };
}

/** Adds a question to the exam and subject in the URL, adds a copy of the one in `from`, or edits an existing one. */
export function QuestionEditorPage() {
  const { questionId } = useParams();
  const [params] = useSearchParams();
  const examId = params.get("exam") ?? "";
  const subjectId = params.get("subject") ?? "";
  const passageId = params.get("passage") ?? "";
  const copiedId = params.get("from") ?? "";
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    loadEditor(questionId, examId, subjectId, passageId, copiedId)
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
            message: getErrorMessage(caught, "Failed to load the question"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [questionId, examId, subjectId, passageId, copiedId]);

  const editor = state.kind === "loaded" ? state.editor : null;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={questionId ? "Edit question" : copiedId ? "Duplicate question" : "Add question"}
        description={editor?.pair}
        backTo={editor ? poolLink(editor.examId, editor.subjectId) : "/admin/mock-exams"}
        backLabel="Back to questions"
      />
      {state.kind === "loading" && <Skeleton className="h-64 w-full" />}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {editor && <QuestionForm key={editor.question.key} questionId={questionId} editor={editor} />}
    </div>
  );
}

function QuestionForm({ questionId, editor }: { questionId?: string; editor: Loaded }) {
  const navigate = useNavigate();
  const [question, setQuestion] = useState(editor.question);
  const [topicId, setTopicId] = useState(editor.topicId);
  const [passageId, setPassageId] = useState(editor.passageId);
  const [explanation, setExplanation] = useState(editor.explanation);
  const [videoFileId, setVideoFileId] = useState(editor.videoFileId);
  const [uploading, setUploading] = useState(false);
  // An uploaded video no question has yet. The server deletes a saved one once it is replaced.
  const unsavedVideo = useRef<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = poolLink(editor.examId, editor.subjectId);

  function discardUnsavedVideo() {
    if (unsavedVideo.current) void deleteFile(unsavedVideo.current).catch(() => undefined);
    unsavedVideo.current = null;
  }

  useEffect(() => discardUnsavedVideo, []);

  function changeVideo(fileId: string | null) {
    discardUnsavedVideo();
    unsavedVideo.current = fileId;
    setVideoFileId(fileId);
  }

  function update(patch: Partial<EditableQuestion>) {
    setQuestion((current) => ({ ...current, ...patch }));
  }

  /** Options carry over between the two choice types; a single choice keeps only its first correct one. */
  function changeType(questionType: MockQuestionType) {
    const plugin = pluginFor(questionType);
    if (plugin) {
      update({ questionType, options: [], answerKeys: [], interaction: plugin.blank() });
      return;
    }
    if (questionType === "FILL_IN_THE_GAP") {
      update({ questionType, options: [], interaction: null });
      return;
    }
    const options = question.options.length > 0 ? question.options : blankQuestion().options;
    const firstCorrect = options.findIndex((option) => option.correct);
    update({
      questionType,
      answerKeys: [],
      interaction: null,
      options:
        questionType === "SINGLE_CHOICE"
          ? options.map((option, index) => ({ ...option, correct: index === firstCorrect }))
          : options,
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    // Leaving while the save is under way must not delete the video it is saving.
    const uploaded = unsavedVideo.current;
    unsavedVideo.current = null;
    try {
      const input = toInput(question, topicId, passageId, explanation, videoFileId);
      await (questionId
        ? editQuestion(questionId, input)
        : createQuestion(editor.examId, editor.subjectId, input));
      void navigate(list);
    } catch (caught) {
      unsavedVideo.current = uploaded;
      setError(getErrorMessage(caught, "Couldn't save the question."));
      setSaving(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} className="space-y-4">
        <Card className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Question type" htmlFor="question-type">
              <Select
                id="question-type"
                value={question.questionType}
                onChange={(event) => changeType(event.target.value as MockQuestionType)}
              >
                {MOCK_QUESTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {QUESTION_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Points" htmlFor="question-points">
              <Input
                id="question-points"
                type="number"
                required
                min={0.01}
                max={999.99}
                step={0.01}
                value={question.points}
                onChange={(event) => update({ points: event.target.value })}
              />
            </FormField>
            <FormField label="Topic (optional)" htmlFor="question-topic">
              <Select
                id="question-topic"
                value={topicId}
                onChange={(event) => setTopicId(event.target.value)}
              >
                <option value="">No topic</option>
                {editor.topics.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Passage (optional)" htmlFor="question-passage">
              <Select
                id="question-passage"
                value={passageId}
                onChange={(event) => setPassageId(event.target.value)}
              >
                <option value="">No passage</option>
                {editor.passages.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField label="Question" htmlFor="question-prompt">
            <RichTextField
              id="question-prompt"
              value={question.prompt}
              onChange={(prompt) => update({ prompt })}
              allowImages
              allowTables
              maxImages={MAX_MOCK_EXAM_IMAGES}
              ariaLabel="Question"
            />
          </FormField>
          {question.interaction ? (
            <PartsFields question={question} onChange={(interaction) => update({ interaction })} />
          ) : question.questionType === "FILL_IN_THE_GAP" ? (
            <AcceptedAnswersField
              id="accepted-answers"
              label="Accepted answers"
              answers={question.answerKeys.map((key) => key.expectedAnswer)}
              onChange={(answers) =>
                update({
                  answerKeys: answers.map((expectedAnswer) => ({
                    key: crypto.randomUUID(),
                    id: null,
                    expectedAnswer,
                  })),
                })
              }
              disabled={false}
            />
          ) : (
            <ChoiceOptionsField
              questionType={question.questionType as "SINGLE_CHOICE" | "MULTI_CHOICE"}
              options={question.options}
              onChange={(options) => update({ options })}
              groupName={question.key}
            />
          )}
        </Card>
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Answer explanation (optional)
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">Learners see this after they submit.</p>
          </div>
          <FormField label="Explanation" htmlFor="question-explanation">
            <RichTextField
              id="question-explanation"
              value={explanation}
              onChange={setExplanation}
              allowImages
              allowTables
              maxImages={MAX_MOCK_EXAM_IMAGES}
              ariaLabel="Explanation"
            />
          </FormField>
          {editor.videoNotCopied && !videoFileId && (
            <Alert variant="info">
              The original&apos;s video isn&apos;t copied. Upload it again if this question needs
              it.
            </Alert>
          )}
          <ExplanationVideoField
            fileId={videoFileId}
            onChange={changeVideo}
            onUploadingChange={setUploading}
            disabled={saving}
          />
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
          <Button
            type="button"
            variant="secondary"
            disabled={saving || uploading}
            onClick={() => setPreviewing(true)}
          >
            Preview
          </Button>
          <Button type="submit" loading={saving} disabled={uploading}>
            Save
          </Button>
        </div>
      </form>
      {previewing && (
        <QuestionPreviewModal
          question={{ ...question, explanation, explanationVideoFileId: videoFileId }}
          passageId={passageId}
          onClose={() => setPreviewing(false)}
        />
      )}
    </>
  );
}

/** The content of a question answered in parts. */
function PartsFields({
  question,
  onChange,
}: {
  question: EditableQuestion;
  onChange: (interaction: object) => void;
}) {
  const plugin = pluginFor(question.questionType);
  if (!plugin) return null;
  const { Author } = plugin;
  const parts = plugin.score(question.interaction, null, 1, "PARTIAL").parts.length;
  return (
    <div className="space-y-4">
      <Suspense fallback={<Skeleton className="h-32 w-full" />}>
        <Author
          key={question.questionType}
          value={question.interaction}
          onChange={onChange}
          disabled={false}
          idPrefix={`question-${question.key}`}
        />
      </Suspense>
      {parts > 1 && (
        <p className="text-sm text-slate-500">
          The points are shared equally between the {parts} parts.
        </p>
      )}
    </div>
  );
}
