import { useState } from "react";
import { getMyMockVideoUrl, myMockVideoPath } from "@/api/mockExams";
import { Button } from "@/components/ui/Button";
import { ResourceViewer } from "@/features/learning/components/ResourceViewer";
import { useMediaStreamUrl } from "@/hooks/useMediaStreamUrl";

/** The video explaining one question. Nothing is fetched until the learner asks for it. */
export function ExplanationVideo({
  attemptId,
  questionId,
}: {
  attemptId: string;
  questionId: string;
}) {
  const [open, setOpen] = useState(false);
  const media = useMediaStreamUrl(
    open ? myMockVideoPath(attemptId, questionId) : undefined,
    getMyMockVideoUrl,
  );
  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Watch explanation
      </Button>
    );
  }
  return (
    <div className="max-w-xl">
      <ResourceViewer
        resourceType="VIDEO"
        title="Answer explanation"
        downloadName="Answer explanation"
        fileUrl={media.url}
        fileError={media.error}
        onMediaUrlExpired={media.refresh}
      />
    </div>
  );
}
