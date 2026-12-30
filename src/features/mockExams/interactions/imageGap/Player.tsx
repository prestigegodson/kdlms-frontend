import { percent } from "@/features/takeHomeQuizzes/interactions/shared/geometry";
import { NormalizedImageStage } from "@/features/takeHomeQuizzes/interactions/shared/NormalizedImageStage";
import { withPart } from "../shared/parts";
import type { PlayerProps } from "../shared/types";
import type { ImageGapPlayerConfig } from "./config";

export function ImageGapPlayer({
  config,
  value,
  onChange,
  disabled,
  renderImage,
}: PlayerProps<ImageGapPlayerConfig>) {
  return (
    // Scrolls sideways on a phone, where shrinking the picture would make the boxes too small to use.
    <div className="overflow-x-auto">
      <p className="sticky left-0 mb-2 text-sm text-slate-600 sm:hidden">
        {config.gaps.length === 1 ? "1 gap" : `${config.gaps.length} gaps`}. Swipe the picture
        sideways to see all of it.
      </p>
      <div className="min-w-[36rem]">
        <NormalizedImageStage
          fileId={config.imageFileId}
          aspect={config.imageAspect}
          alt="Picture with gaps to fill in"
          renderImage={renderImage}
        >
          {config.gaps.map(({ id, box }, index) => (
            <input
              key={id}
              aria-label={`Gap ${index + 1}`}
              value={value?.parts[id] ?? ""}
              onChange={(event) => onChange(withPart(value, id, event.target.value))}
              disabled={disabled}
              maxLength={500}
              autoComplete="off"
              className="absolute select-text rounded border-2 border-brand-500 bg-white p-0 text-center text-base text-slate-900 focus:ring-2 focus:ring-brand-400"
              style={{
                left: percent(box.x),
                top: percent(box.y),
                width: percent(box.w),
                height: percent(box.h),
              }}
            />
          ))}
        </NormalizedImageStage>
      </div>
    </div>
  );
}
