import type { Shape } from "@/features/takeHomeQuizzes/interactions/shared/geometry";
import { NormalizedImageStage } from "@/features/takeHomeQuizzes/interactions/shared/NormalizedImageStage";
import { RegionBadge } from "@/features/takeHomeQuizzes/interactions/shared/RegionBadge";
import { ShapeOverlay } from "@/features/takeHomeQuizzes/interactions/shared/ShapeOverlay";
import { PartReviewList } from "../shared/PartReviewList";
import type { ReviewProps } from "../shared/types";
import type { ImageGapConfig } from "./config";

export function ImageGapReview({
  config,
  response,
  parts,
  renderImage,
  perspective,
}: ReviewProps<ImageGapConfig>) {
  const correct = new Set(parts.filter((part) => part.correct).map((part) => part.partId));
  const shapes = config.gaps.map(({ id, box }) => ({
    id,
    shape: { kind: "RECT", ...box } as Shape,
  }));
  return (
    <div className="space-y-3">
      <NormalizedImageStage
        fileId={config.imageFileId}
        aspect={config.imageAspect}
        alt="Picture with numbered gaps"
        renderImage={renderImage}
      >
        <ShapeOverlay
          aspect={config.imageAspect}
          shapes={shapes.map(({ id, shape }) => ({
            key: id,
            shape,
            tone: correct.has(id) ? "correct" : "wrong",
          }))}
        />
        {shapes.map(({ id, shape }, index) => (
          <RegionBadge key={id} shape={shape} aspect={config.imageAspect} number={index + 1} />
        ))}
      </NormalizedImageStage>
      <PartReviewList
        perspective={perspective}
        parts={config.gaps.map((gap, index) => ({
          id: gap.id,
          name: `Gap ${index + 1}`,
          correct: correct.has(gap.id),
          given: response?.parts[gap.id] ?? null,
          expected: gap.acceptedAnswers.join(" or "),
        }))}
      />
    </div>
  );
}
