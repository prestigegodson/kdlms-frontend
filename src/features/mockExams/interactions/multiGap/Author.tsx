import { useRef } from "react";
import { MAX_MOCK_EXAM_IMAGES } from "@/api/mockExams";
import { RichTextField } from "@/components/richText/RichTextField";
import { FormField } from "@/components/ui/FormField";
import { AcceptedAnswersField } from "../shared/AcceptedAnswersField";
import type { AuthorProps } from "../shared/types";
import { gapNumbers, type MultiGapConfig } from "./config";

/** Text with numbered gaps, and the answers each accepts. */
export function MultiGapAuthor({
  value,
  onChange,
  disabled,
  idPrefix,
}: AuthorProps<MultiGapConfig>) {
  // Keeps the answers of a gap that is cut and pasted, or deleted and typed again.
  const removed = useRef(new Map<number, MultiGapConfig["gaps"][number]>());

  function changeText(text: string) {
    value.gaps.forEach((gap) => removed.current.set(gap.number, gap));
    onChange({
      text,
      gaps: gapNumbers(text).map(
        (number) =>
          removed.current.get(number) ?? {
            id: crypto.randomUUID(),
            number,
            acceptedAnswers: [""],
          },
      ),
    });
  }

  return (
    <div className="space-y-4">
      <FormField
        label="Text with gaps"
        htmlFor={`${idPrefix}-text`}
        description="Type [[1]], [[2]] and so on where each gap goes, for example: The area is [[1]] cm."
      >
        <RichTextField
          id={`${idPrefix}-text`}
          value={value.text}
          onChange={changeText}
          allowImages
          allowTables
          maxImages={MAX_MOCK_EXAM_IMAGES}
          disabled={disabled}
          ariaLabel="Text with gaps"
        />
      </FormField>
      {value.gaps.map((gap) => (
        <AcceptedAnswersField
          key={gap.id}
          id={`${idPrefix}-${gap.id}`}
          label={`Gap ${gap.number}`}
          answers={gap.acceptedAnswers}
          onChange={(acceptedAnswers) =>
            onChange({
              ...value,
              gaps: value.gaps.map((other) =>
                other.id === gap.id ? { ...other, acceptedAnswers } : other,
              ),
            })
          }
          disabled={disabled}
        />
      ))}
    </div>
  );
}
