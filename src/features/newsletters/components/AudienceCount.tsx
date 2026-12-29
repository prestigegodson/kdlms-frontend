import { useState } from "react";
import type { AudiencePreview } from "@/api/newsletters";
import { Spinner } from "@/components/ui/Spinner";
import type { AudienceCountState } from "./useAudiencePreview";

interface AudienceCountProps {
  state: AudienceCountState;
  /** The per-segment counts, shown ahead of duplicates and unsubscribes; falsy entries are skipped. */
  parts: (preview: AudiencePreview) => Array<string | false>;
}

/**
 * How many people a newsletter would reach, resolved by the server exactly as a real send would be -
 * duplicates and unsubscribed addresses are already taken out.
 */
export function AudienceCount({ state, parts }: AudienceCountProps) {
  const [showSample, setShowSample] = useState(false);
  const { preview } = state;
  return (
    <div className="rounded-panel bg-slate-50 px-4 py-3 text-sm" aria-live="polite">
      {state.error ? (
        <p className="text-red-700">{state.error}</p>
      ) : preview === null ? (
        <p className="flex items-center gap-2 text-slate-500">
          <Spinner /> Counting recipients…
        </p>
      ) : (
        <>
          <p className="flex items-center gap-2 font-medium text-slate-900">
            {preview.total.toLocaleString()} {preview.total === 1 ? "recipient" : "recipients"}
            {state.counting && <Spinner />}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {[
              ...parts(preview),
              preview.duplicates > 0 && `${preview.duplicates} duplicates removed`,
              preview.suppressed > 0 && `${preview.suppressed} unsubscribed, left out`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {preview.sample.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSample((open) => !open)}
              className="mt-1 text-xs text-brand-600 hover:text-brand-700 mobile:min-h-11"
            >
              {showSample ? "Hide sample" : "Show sample"}
            </button>
          )}
          {showSample && (
            <ul className="mt-2 space-y-1 text-xs text-slate-600">
              {preview.sample.map((recipient) => (
                <li key={recipient.email} className="break-all">
                  {recipient.email}
                  {recipient.name ? ` - ${recipient.name}` : ""}
                  {recipient.schoolName ? ` (${recipient.schoolName})` : ""}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
