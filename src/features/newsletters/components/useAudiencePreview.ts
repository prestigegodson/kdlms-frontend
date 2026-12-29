import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  type AudiencePreview,
  type NewsletterAudience,
  type NewsletterScope,
  previewAudience,
} from "@/api/newsletters";

export interface AudienceCountState {
  preview: AudiencePreview | null;
  error: string | null;
  counting: boolean;
}

/** The server's live recipient count for an audience, re-counted a beat after it changes. */
export function useAudiencePreview(
  scope: NewsletterScope,
  audience: NewsletterAudience,
  onPreview?: (preview: AudiencePreview | null) => void,
): AudienceCountState {
  const [preview, setPreview] = useState<AudiencePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [counting, setCounting] = useState(false);

  const audienceKey = JSON.stringify(audience);
  useEffect(() => {
    let cancelled = false;
    const timeout = setTimeout(() => {
      setCounting(true);
      previewAudience(scope, JSON.parse(audienceKey) as NewsletterAudience)
        .then((result) => {
          if (cancelled) return;
          setPreview(result);
          setError(null);
          onPreview?.(result);
        })
        .catch((caught: unknown) => {
          if (cancelled) return;
          setPreview(null);
          setError(getErrorMessage(caught, "Couldn't count the recipients."));
          onPreview?.(null);
        })
        .finally(() => {
          if (!cancelled) setCounting(false);
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-count only when the audience itself changes
  }, [scope, audienceKey]);

  return { preview, error, counting };
}
