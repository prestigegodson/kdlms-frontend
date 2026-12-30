import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { getFileMediaUrl } from "@/api/files";
import { getPassage, getQuestion, type MockPassage } from "@/api/mockExams";
import { ParticipantNounProvider } from "@/components/ParticipantNoun";
import { Alert } from "@/components/ui/Alert";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { QuizPreviewModal } from "@/features/takeHomeQuizzes/components/QuizPreviewModal";
import type { EditableQuestion } from "@/features/takeHomeQuizzes/editableQuestion";
import { ExplanationVideo } from "../../components/ExplanationVideo";
import { toEditable } from "../editableMockQuestion";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; question: EditableQuestion; passage: MockPassage | null }
  | { kind: "error"; message: string };

interface QuestionPreviewModalProps {
  /** A saved question's id, or the editor's question as it stands. */
  question: string | EditableQuestion;
  /** The editor's chosen passage. A saved question brings its own. */
  passageId?: string;
  onClose: () => void;
}

const TITLE = "Preview question";

async function load(question: string | EditableQuestion, passageId?: string) {
  const saved = typeof question === "string" ? await getQuestion(question) : null;
  const usedPassageId = saved ? saved.passageId : passageId;
  return {
    question: saved ? toEditable(saved) : (question as EditableQuestion),
    passage: usedPassageId ? await getPassage(usedPassageId) : null,
  };
}

/** One question in the learners' own player, then their review of it. Nothing is saved. */
export function QuestionPreviewModal({ question, passageId, onClose }: QuestionPreviewModalProps) {
  const [state, setState] = useState<State>({ kind: "loading" });
  // The question as it was when the preview opened.
  const [opened] = useState({ question, passageId });

  useEffect(() => {
    let cancelled = false;
    load(opened.question, opened.passageId)
      .then((loaded) => {
        if (!cancelled) setState({ kind: "loaded", ...loaded });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the preview"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [opened]);

  if (state.kind !== "loaded") {
    return (
      <Modal open onClose={onClose} title={TITLE} size="xxl">
        {state.kind === "loading" ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <Alert variant="error">{state.message}</Alert>
        )}
      </Modal>
    );
  }

  const { passage } = state;
  const videoFileId = state.question.explanationVideoFileId;
  return (
    <ParticipantNounProvider noun="learner">
      <QuizPreviewModal
        heading={TITLE}
        title={TITLE}
        instructions=""
        timed={false}
        durationMinutes={null}
        shuffleQuestions={false}
        shuffleChoices={false}
        questions={[{ ...state.question, stimulusKey: passage?.id ?? null }]}
        stimuli={
          passage
            ? [
                {
                  key: passage.id,
                  id: passage.id,
                  kind: "PASSAGE",
                  title: passage.title,
                  body: passage.body,
                  paragraphLabels: false,
                },
              ]
            : []
        }
        theme={null}
        skipIntro
        allowGaps
        noun="mock exam"
        renderExplanationVideo={() =>
          videoFileId && <ExplanationVideo source={videoFileId} fetchUrl={getFileMediaUrl} />
        }
        onClose={onClose}
      />
    </ParticipantNounProvider>
  );
}
