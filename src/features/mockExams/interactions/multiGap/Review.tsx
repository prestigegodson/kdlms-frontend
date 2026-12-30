import { Fragment } from "react";
import { RichContent } from "@/components/richText/RichContent";
import { PartReviewList } from "../shared/PartReviewList";
import type { ReviewProps } from "../shared/types";
import { type MultiGapConfig, splitAtGaps } from "./config";

export function MultiGapReview({
  config,
  response,
  parts,
  renderImage,
  perspective,
}: ReviewProps<MultiGapConfig>) {
  const correct = new Set(parts.filter((part) => part.correct).map((part) => part.partId));
  return (
    <div className="space-y-3">
      <RichContent
        html={config.text}
        renderImage={renderImage}
        renderText={(text) =>
          splitAtGaps(text).map((piece, index) => (
            <Fragment key={index}>
              {typeof piece === "number" ? (
                <span className="mx-1 inline-block rounded border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-600">
                  Gap {piece}
                </span>
              ) : (
                piece
              )}
            </Fragment>
          ))
        }
        className="space-y-2 break-words text-sm text-slate-900"
      />
      <PartReviewList
        perspective={perspective}
        parts={config.gaps.map((gap) => ({
          id: gap.id,
          name: `Gap ${gap.number}`,
          correct: correct.has(gap.id),
          given: response?.parts[gap.id] ?? null,
          expected: gap.acceptedAnswers.join(" or "),
        }))}
      />
    </div>
  );
}
