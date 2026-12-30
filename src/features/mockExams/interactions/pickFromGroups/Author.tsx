import { Copy, Plus, X } from "lucide-react";
import { MAX_MOCK_EXAM_IMAGES } from "@/api/mockExams";
import { RichTextField } from "@/components/richText/RichTextField";
import { Button } from "@/components/ui/Button";
import type { AuthorProps } from "../shared/types";
import {
  blankGroup,
  blankOption,
  MAX_GROUP_OPTIONS,
  MAX_GROUPS,
  type OptionGroup,
  type PickFromGroupsConfig,
} from "./config";

/** Labelled groups, each with its options and the one that is correct. */
export function PickFromGroupsAuthor({
  value,
  onChange,
  disabled,
  idPrefix,
}: AuthorProps<PickFromGroupsConfig>) {
  const { groups } = value;

  function update(id: string, patch: Partial<OptionGroup>) {
    onChange({
      groups: groups.map((group) => (group.id === id ? { ...group, ...patch } : group)),
    });
  }

  function setLabel(group: OptionGroup, optionId: string, label: string) {
    update(group.id, {
      options: group.options.map((option) =>
        option.id === optionId ? { ...option, label } : option,
      ),
    });
  }

  return (
    <div className="space-y-4">
      {groups.map((group, index) => {
        const name = `Group ${index + 1}`;
        return (
          <fieldset
            key={group.id}
            className="min-w-0 space-y-2 rounded-control border border-slate-200 p-3"
          >
            <legend className="px-1 text-sm font-medium text-slate-700">{name}</legend>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="mb-1 text-xs text-slate-500">Label, for example: Smallest</p>
                <RichTextField
                  value={group.label}
                  onChange={(label) => update(group.id, { label })}
                  singleLine
                  disabled={disabled}
                  ariaLabel={`${name} label`}
                />
              </div>
              {!disabled && groups.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove group ${index + 1}`}
                  onClick={() => onChange({ groups: groups.filter(({ id }) => id !== group.id) })}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>
            <p className="text-xs text-slate-500">Options. Mark the correct one.</p>
            {group.options.map((option, optionIndex) => (
              <div key={option.id} className="flex items-start gap-2">
                <input
                  type="radio"
                  name={`${idPrefix}-${group.id}`}
                  aria-label={`${name}: option ${optionIndex + 1} is correct`}
                  checked={group.correctOptionId === option.id}
                  onChange={() => update(group.id, { correctOptionId: option.id })}
                  disabled={disabled}
                  className="mt-3 h-4 w-4 shrink-0 border-slate-300 text-brand-500"
                />
                <div className="min-w-0 flex-1">
                  <RichTextField
                    value={option.label}
                    onChange={(label) => setLabel(group, option.id, label)}
                    singleLine
                    allowImages
                    maxImages={MAX_MOCK_EXAM_IMAGES}
                    disabled={disabled}
                    ariaLabel={`${name}: option ${optionIndex + 1}`}
                  />
                </div>
                {!disabled && group.options.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-1"
                    aria-label={`${name}: remove option ${optionIndex + 1}`}
                    onClick={() =>
                      update(group.id, {
                        options: group.options.filter(({ id }) => id !== option.id),
                        correctOptionId:
                          group.correctOptionId === option.id ? null : group.correctOptionId,
                      })
                    }
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))}
            {!disabled && (
              <div className="flex flex-wrap gap-2">
                {group.options.length < MAX_GROUP_OPTIONS && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => update(group.id, { options: [...group.options, blankOption()] })}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add option
                  </Button>
                )}
                {index > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      update(group.id, {
                        options: groups[index - 1].options.map(({ label }) => ({
                          id: crypto.randomUUID(),
                          label,
                        })),
                        correctOptionId: null,
                      })
                    }
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" /> Copy options from the group
                    above
                  </Button>
                )}
              </div>
            )}
          </fieldset>
        );
      })}
      {!disabled && groups.length < MAX_GROUPS && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onChange({ groups: [...groups, blankGroup()] })}
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Add group
        </Button>
      )}
    </div>
  );
}
