import { Fragment } from "react";
import { RichContent } from "@/components/richText/RichContent";
import { Input } from "@/components/ui/Input";
import { withPart } from "../shared/parts";
import type { PlayerProps } from "../shared/types";
import { type MultiGapPlayerConfig, splitAtGaps } from "./config";

export function MultiGapPlayer({
  config,
  value,
  onChange,
  disabled,
  renderImage,
}: PlayerProps<MultiGapPlayerConfig>) {
  function gapInput(number: number) {
    const gap = config.gaps.find((candidate) => candidate.number === number);
    if (!gap) return null;
    return (
      <span className="mx-1 my-0.5 inline-block w-28 align-middle">
        <Input
          aria-label={`Gap ${number}`}
          value={value?.parts[gap.id] ?? ""}
          onChange={(event) => onChange(withPart(value, gap.id, event.target.value))}
          disabled={disabled}
          maxLength={500}
          autoComplete="off"
        />
      </span>
    );
  }

  return (
    <RichContent
      html={config.text}
      renderImage={renderImage}
      renderText={(text) =>
        splitAtGaps(text).map((piece, index) => (
          <Fragment key={index}>{typeof piece === "number" ? gapInput(piece) : piece}</Fragment>
        ))
      }
      className="space-y-2 break-words text-base text-slate-900"
    />
  );
}
