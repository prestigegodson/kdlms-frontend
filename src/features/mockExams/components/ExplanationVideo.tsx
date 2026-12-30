import { useState } from "react";
import type { MediaStreamUrlView } from "@/api/learning";
import { Button } from "@/components/ui/Button";
import { ResourceViewer } from "@/features/learning/components/ResourceViewer";
import { useMediaStreamUrl } from "@/hooks/useMediaStreamUrl";

/** The video explaining one question. Nothing is fetched until the learner asks for it. */
export function ExplanationVideo({
  source,
  fetchUrl,
}: {
  /** What `fetchUrl` is given. */
  source: string;
  /** A module-level function - see `useMediaStreamUrl`. */
  fetchUrl: (source: string) => Promise<MediaStreamUrlView>;
}) {
  const [open, setOpen] = useState(false);
  const media = useMediaStreamUrl(open ? source : undefined, fetchUrl);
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
