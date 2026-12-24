import { ChevronDown, Search, X } from "lucide-react";
import { type ChangeEvent, type KeyboardEvent, useState } from "react";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { FilterOptionList } from "@/features/creators/public/FilterOptionList";
import type { FilterChanges, FilterField } from "@/features/creators/public/filterOptions";
import { useFilterSearch } from "@/features/creators/public/useFilterSearch";

interface FilterComboboxProps {
  field: FilterField;
  onChange: (changes: FilterChanges) => void;
}

/** A dropdown you can type in to search its choices. */
export function FilterCombobox({ field, onChange }: FilterComboboxProps) {
  const { id, label, any, searchLabel, value, valueLabel, disabled } = field;
  const [open, setOpen] = useState(false);
  const { query, search, handleKeyDown, listId, activeId, list } = useFilterSearch(field, pick);

  function close() {
    setOpen(false);
    search("");
  }

  function pick(next: string) {
    if (next !== value) onChange(field.changes(next));
    close();
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const typed = event.target.value;
    // Typing into a closed field starts a new search instead of editing the chosen name.
    if (open) search(typed);
    else search(typed.startsWith(valueLabel) ? typed.slice(valueLabel.length) : "");
    setOpen(true);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") close();
    else if (open) handleKeyDown(event);
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    }
  }

  const Icon = open ? Search : ChevronDown;
  return (
    <FormField label={label} htmlFor={id} className="min-w-0">
      <div className="relative">
        <Input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? activeId : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={open ? searchLabel : any}
          value={open ? query : valueLabel}
          onChange={handleChange}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={close}
          onKeyDown={onKeyDown}
          className="h-11 truncate pr-10 placeholder:text-slate-500"
        />
        {value && !open ? (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={() => onChange(field.changes(""))}
            className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-control text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <Icon
            className="pointer-events-none absolute right-3.5 top-3.5 h-4 w-4 text-slate-500"
            aria-hidden="true"
          />
        )}
        {open && (
          <FilterOptionList
            {...list}
            className="absolute left-0 top-full z-20 mt-1.5 max-h-[296px] w-full min-w-[248px] overflow-y-auto rounded-panel border border-slate-200 bg-white p-1.5 shadow-lg"
          />
        )}
      </div>
    </FormField>
  );
}
