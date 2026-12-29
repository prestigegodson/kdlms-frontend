import { useEffect, useRef, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  deleteFile,
  getFileMediaUrl,
  uploadLimitFor,
  uploadLimitLabel,
  uploadMediaFile,
} from "@/api/files";
import { Button } from "@/components/ui/Button";
import { ResourceViewer } from "@/features/learning/components/ResourceViewer";
import { useMediaStreamUrl } from "@/hooks/useMediaStreamUrl";

const MP4 = "video/mp4";

/** Uploads, previews, replaces and removes the MP4 that explains an answer. */
export function ExplanationVideoField({
  fileId,
  onChange,
  onUploadingChange,
  disabled,
}: {
  fileId: string | null;
  /** Gets the newly uploaded file, or null once the video is removed. */
  onChange: (fileId: string | null) => void;
  onUploadingChange: (uploading: boolean) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  /** 0 to 100; null when nothing is uploading. */
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const media = useMediaStreamUrl(fileId ?? undefined, getFileMediaUrl);

  useEffect(() => () => upload.current?.abort(), []);

  async function choose(file: File | undefined) {
    if (!file) return;
    if (file.type !== MP4) {
      setError("Choose an MP4 video.");
      return;
    }
    if (file.size > uploadLimitFor(MP4)) {
      setError(`The video is larger than ${uploadLimitLabel(MP4)}. Choose a smaller one.`);
      return;
    }
    const abort = new AbortController();
    upload.current = abort;
    setError(null);
    setProgress(0);
    onUploadingChange(true);
    try {
      const stored = await uploadMediaFile(file, {
        purpose: "MOCK_EXAM_VIDEO",
        signal: abort.signal,
        onProgress: (fraction) => {
          if (!abort.signal.aborted) setProgress(Math.round(fraction * 100));
        },
      });
      if (abort.signal.aborted) {
        // Cancelled too late to stop it.
        void deleteFile(stored.fileId).catch(() => undefined);
        return;
      }
      onChange(stored.fileId);
    } catch (caught) {
      if (abort.signal.aborted) return;
      setError(getErrorMessage(caught, "Couldn't upload the video."));
    }
    finish();
  }

  function finish() {
    upload.current = null;
    setProgress(null);
    onUploadingChange(false);
  }

  function cancel() {
    upload.current?.abort();
    finish();
  }

  return (
    <div role="group" aria-label="Video" className="space-y-3">
      <div>
        <p className="text-sm font-medium text-slate-700">Video</p>
        <p className="mt-0.5 text-xs text-slate-500">MP4 only, up to {uploadLimitLabel(MP4)}.</p>
      </div>
      {fileId && (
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
      )}
      <input
        ref={input}
        type="file"
        accept={MP4}
        aria-label="Video file"
        className="hidden"
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          // Lets the same file be chosen again after a failure.
          event.target.value = "";
        }}
      />
      {progress === null ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={() => input.current?.click()}
          >
            {fileId ? "Replace video" : "Upload video"}
          </Button>
          {fileId && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => onChange(null)}
            >
              Remove video
            </Button>
          )}
        </div>
      ) : (
        <div className="flex max-w-xl items-center gap-3" aria-live="polite">
          <div className="min-w-0 flex-1 space-y-1">
            <div
              className="h-1.5 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <div
                className="h-full bg-brand-500 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-slate-500">
              {progress < 100 ? `Uploading ${progress}%` : "Checking file…"}
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={cancel}>
            Cancel upload
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
