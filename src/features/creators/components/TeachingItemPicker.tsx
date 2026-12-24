import { useState } from "react";
import { MAX_CATALOG_NAME } from "@/api/teaching";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { type ItemDraft, sameItem, sameName } from "@/features/creators/teachingItems";

interface TeachingItemPickerProps {
  id: string;
  label: string;
  noun: "subject" | "exam";
  options: ItemDraft[];
  /** Already added, so not offered again. */
  chosen: ItemDraft[];
  onAdd: (item: ItemDraft) => void;
}

/** Adds a subject or exam from the list, or suggests one that isn't on it. */
export function TeachingItemPicker({
  id,
  label,
  noun,
  options,
  chosen,
  onAdd,
}: TeachingItemPickerProps) {
  const [suggesting, setSuggesting] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const available = options.filter((option) => !chosen.some((item) => sameItem(item, option)));

  function close() {
    setSuggesting(false);
    setName("");
    setError(null);
  }

  function suggest() {
    const normalized = name.replace(/\s+/g, " ").trim();
    if (normalized.length < 2) {
      setError(`Enter the ${noun}'s name.`);
      return;
    }
    if (chosen.some((item) => sameName(item.name, normalized))) {
      setError(`You've already added ${normalized}.`);
      return;
    }
    const listed = options.find((option) => sameName(option.name, normalized));
    onAdd(listed ?? { id: null, name: normalized, status: "PENDING" });
    close();
  }

  if (suggesting) {
    return (
      <FormField
        label={`Suggest ${noun === "exam" ? "an exam" : "a subject"}`}
        htmlFor={`${id}-suggestion`}
        description="It shows on your page once we've approved it. We'll email you."
        error={error ?? undefined}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id={`${id}-suggestion`}
            aria-describedby={`${id}-suggestion-description`}
            autoFocus
            maxLength={MAX_CATALOG_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              // Enter adds the suggestion instead of saving the whole form.
              if (event.key === "Enter") {
                event.preventDefault();
                suggest();
              }
            }}
          />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={suggest}>
              Add
            </Button>
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
          </div>
        </div>
      </FormField>
    );
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <FormField label={label} htmlFor={id} className="flex-1">
        <Select
          id={id}
          value=""
          onChange={(event) => {
            const item = available.find(
              (option) => (option.id ?? option.name) === event.target.value,
            );
            if (item) onAdd(item);
          }}
        >
          <option value="">Choose {noun === "exam" ? "an exam" : "a subject"}…</option>
          {available.map((option) => (
            <option key={option.id ?? option.name} value={option.id ?? option.name}>
              {option.name}
            </option>
          ))}
        </Select>
      </FormField>
      <Button type="button" variant="ghost" onClick={() => setSuggesting(true)}>
        Suggest {noun === "exam" ? "an exam" : "a subject"}
      </Button>
    </div>
  );
}
