import { FormField } from "@/components/ui/FormField";
import type { RectShape, Shape } from "@/features/takeHomeQuizzes/interactions/shared/geometry";
import { RegionEditor } from "@/features/takeHomeQuizzes/interactions/shared/RegionEditor";
import { AcceptedAnswersField } from "../shared/AcceptedAnswersField";
import type { AuthorProps } from "../shared/types";
import { type ImageGapConfig, MAX_IMAGE_GAPS } from "./config";

interface GapRegion {
  id: string;
  shape: Shape;
  acceptedAnswers: string[];
}

/** A picture with a box drawn for each gap, and the answers each accepts. */
export function ImageGapAuthor({
  value,
  onChange,
  disabled,
  idPrefix,
}: AuthorProps<ImageGapConfig>) {
  function changeRegions(regions: GapRegion[]) {
    onChange({
      ...value,
      gaps: regions.map(({ id, shape, acceptedAnswers }) => {
        // Only rectangles can be drawn here.
        const { x, y, w, h } = shape as RectShape;
        return { id, box: { x, y, w, h }, acceptedAnswers };
      }),
    });
  }

  const regions: GapRegion[] = value.gaps.map(({ id, box, acceptedAnswers }) => ({
    id,
    shape: { kind: "RECT", ...box },
    acceptedAnswers,
  }));

  return (
    <FormField
      label="Picture and gaps"
      description="Add the picture, then draw a box over each place learners type an answer."
    >
      <RegionEditor
        imageFileId={value.imageFileId}
        imageAspect={value.imageAspect}
        onImageChange={(imageFileId, imageAspect) =>
          onChange({ ...value, imageFileId, imageAspect })
        }
        regions={regions}
        onRegionsChange={changeRegions}
        createRegion={(shape) => ({ id: crypto.randomUUID(), shape, acceptedAnswers: [""] })}
        allowedKinds={["RECT"]}
        maxRegions={MAX_IMAGE_GAPS}
        regionName={(index) => `Gap ${index + 1}`}
        disabled={disabled}
        renderRegionPanel={(gap, index) => (
          <AcceptedAnswersField
            id={`${idPrefix}-${gap.id}`}
            label={`Answer to gap ${index + 1}`}
            answers={gap.acceptedAnswers}
            onChange={(acceptedAnswers) =>
              changeRegions(
                regions.map((other) =>
                  other.id === gap.id ? { ...other, acceptedAnswers } : other,
                ),
              )
            }
            disabled={disabled}
          />
        )}
      />
    </FormField>
  );
}
