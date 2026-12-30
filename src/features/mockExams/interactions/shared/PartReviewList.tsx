import { Check, X } from "lucide-react";
import type { ReactNode } from "react";
import { useParticipantNoun } from "@/components/ParticipantNoun";

export interface ReviewedPart {
  id: string;
  name: ReactNode;
  correct: boolean;
  /** Null when it wasn't answered. */
  given: ReactNode;
  expected: ReactNode;
}

/** Each part with the answer given and, unless it was right, the correct one. */
export function PartReviewList({
  parts,
  perspective,
}: {
  parts: ReviewedPart[];
  perspective: "staff" | "self";
}) {
  const { Singular } = useParticipantNoun();
  return (
    <ol className="space-y-1 text-sm">
      {parts.map(({ id, name, correct, given, expected }) => (
        <li
          key={id}
          className={`flex flex-wrap items-start gap-x-3 gap-y-1 rounded-control border px-3 py-1.5 ${
            correct ? "border-green-300 bg-green-50" : "border-red-300 bg-red-50"
          }`}
        >
          {correct ? (
            <Check
              role="img"
              className="mt-0.5 h-4 w-4 shrink-0 text-green-600"
              aria-label="Correct"
            />
          ) : (
            <X role="img" className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-label="Wrong" />
          )}
          <div className="font-semibold text-slate-700">{name}</div>
          <div className="min-w-0 break-words">
            <span className="text-slate-500">
              {perspective === "self" ? "Your answer" : `${Singular}'s answer`}:{" "}
            </span>
            {given ?? <span className="text-slate-500">No answer</span>}
          </div>
          {!correct && (
            <div className="min-w-0 break-words">
              <span className="text-slate-500">Correct answer: </span>
              {expected}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
