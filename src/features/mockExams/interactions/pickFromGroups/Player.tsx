import { RichContent } from "@/components/richText/RichContent";
import { withPart } from "../shared/parts";
import type { PlayerProps } from "../shared/types";
import type { PickFromGroupsPlayerConfig } from "./config";

export function PickFromGroupsPlayer({
  config,
  value,
  onChange,
  disabled,
  renderImage,
}: PlayerProps<PickFromGroupsPlayerConfig>) {
  return (
    <div className="space-y-5">
      {config.groups.map((group) => (
        <fieldset key={group.id} className="min-w-0">
          <legend className="mb-2 text-base font-semibold text-slate-900">
            <RichContent html={group.label} renderImage={renderImage} />
          </legend>
          <div className="flex flex-wrap gap-2">
            {group.options.map((option) => (
              <label
                key={option.id}
                className="flex min-h-11 min-w-[3.5rem] cursor-pointer select-none items-center justify-center rounded-control border-2 border-slate-200 bg-white px-4 py-2 text-base text-slate-900 transition-colors hover:border-brand-200 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50 has-[:checked]:font-semibold has-[:checked]:text-brand-800 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-400"
              >
                <input
                  type="radio"
                  name={`group-${group.id}`}
                  className="mr-2 h-4 w-4 shrink-0 border-slate-300 text-brand-500"
                  checked={value?.parts[group.id] === option.id}
                  onChange={() => onChange(withPart(value, group.id, option.id))}
                  disabled={disabled}
                />
                <RichContent
                  html={option.label}
                  renderImage={renderImage}
                  className="min-w-0 break-words"
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
