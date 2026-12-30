import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QuizReview, type QuizReviewQuestion } from "./QuizReview";

const QUESTION: QuizReviewQuestion = {
  id: "q1",
  position: 1,
  questionType: "FILL_IN_THE_GAP",
  prompt: "<p>Gravity?</p>",
  points: 1,
  options: [],
  acceptedAnswers: ["9.8"],
  selectedOptionIds: [],
  textAnswer: "9.8",
  awardedPoints: 1,
};

describe("QuizReview explanations", () => {
  it("shows nothing extra for a question without one", () => {
    render(<QuizReview questions={[QUESTION]} renderImage={() => null} />);
    expect(screen.queryByText("Explanation")).not.toBeInTheDocument();
  });

  it("shows the text and the video of a question that has them", () => {
    render(
      <QuizReview
        questions={[{ ...QUESTION, explanation: "<p>Because.</p>", hasExplanationVideo: true }]}
        renderImage={() => null}
        renderExplanationVideo={(id) => <span>Video of {id}</span>}
      />,
    );
    expect(screen.getByText("Because.")).toBeInTheDocument();
    expect(screen.getByText("Video of q1")).toBeInTheDocument();
  });
});
