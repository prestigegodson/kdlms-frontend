import type { MockQuestion } from "@/api/mockExams";
import { blankQuestion, type EditableQuestion } from "@/features/takeHomeQuizzes/editableQuestion";

/** A pool question in the shape the quiz field components and preview share. */
export function toEditable(question: MockQuestion): EditableQuestion {
  return {
    ...blankQuestion(),
    id: question.id,
    questionType: question.type,
    prompt: question.prompt,
    points: String(question.points),
    options: question.options.map((option) => ({ ...option, key: option.id })),
    interaction: question.interaction ?? null,
    answerKeys: question.acceptedAnswers.map((expectedAnswer) => ({
      key: crypto.randomUUID(),
      id: null,
      expectedAnswer,
    })),
    explanation: question.explanation,
    explanationVideoFileId: question.explanationVideoFileId,
  };
}
