import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { drawSample, getMock, type MockExam, type SamplePaper } from "@/api/mockExams";
import { ParticipantNounProvider } from "@/components/ParticipantNoun";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { QuizPreviewModal } from "@/features/takeHomeQuizzes/components/QuizPreviewModal";
import { toEditable } from "../editableMockQuestion";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; mock: MockExam; paper: SamplePaper }
  | { kind: "error"; message: string };

const TITLE = "Sample paper";

/** One randomly drawn paper of a mock exam, in the learners' own player. Nothing is saved. */
export function SamplePaperModal({ mockId, onClose }: { mockId: string; onClose: () => void }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [draw, setDraw] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getMock(mockId), drawSample(mockId)])
      .then(([mock, paper]) => {
        if (!cancelled) setState({ kind: "loaded", mock, paper });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({ kind: "error", message: getErrorMessage(caught, "Failed to draw a paper") });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mockId, draw]);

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

  const { mock, paper } = state;
  return (
    <ParticipantNounProvider noun="learner">
      <QuizPreviewModal
        heading={TITLE}
        title={mock.title}
        instructions={mock.instructions ?? ""}
        timed
        durationMinutes={mock.durationMinutes}
        shuffleQuestions={false}
        shuffleChoices={false}
        questions={paper.questions.map((question) => ({
          ...toEditable(question),
          stimulusKey: question.passageId ?? null,
        }))}
        stimuli={paper.passages.map(({ id, title, body }) => ({
          key: id,
          id,
          kind: "PASSAGE",
          title,
          body,
          paragraphLabels: false,
        }))}
        theme={null}
        extraAction={
          <Button
            variant="secondary"
            onClick={() => {
              setState({ kind: "loading" });
              setDraw(draw + 1);
            }}
          >
            Draw another
          </Button>
        }
        onClose={onClose}
      />
    </ParticipantNounProvider>
  );
}
