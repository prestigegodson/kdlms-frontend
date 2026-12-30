import { downloadMyMockImage, myMockImagePath } from "@/api/mockExams";
import { QUIZ_IMAGE_SIZE_CLASS } from "@/features/takeHomeQuizzes/runner/quizImageSizes";
import { useObjectUrl } from "@/hooks/useObjectUrl";

/** One image of the learner's own attempt, whose endpoint needs their login. */
export function MockExamImage({
  attemptId,
  fileId,
  alt,
  size,
}: {
  attemptId: string;
  fileId: string;
  alt: string;
  size: "prompt" | "option";
}) {
  const url = useObjectUrl(myMockImagePath(attemptId, fileId), downloadMyMockImage);
  if (!url) return null;
  return <img src={url} alt={alt} loading="lazy" className={QUIZ_IMAGE_SIZE_CLASS[size]} />;
}
