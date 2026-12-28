import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { MAX_CATALOG_NAME } from "@/api/teaching";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { type ItemDraft, sameItem, sameName } from "@/features/creators/teachingItems";

interface TeachingItemPickerProps {
  id: string;
  label: string;
  noun: "subject" | "exam";
  options: ItemDraft[];
  /** Already added, so not offered again. */
  chosen: ItemDraft[];
  onAdd: (item: ItemDraft) => void;
  /** Off when only the listed options are accepted. */
  allowSuggest?: boolean;
}

/** Searches the list for a subject or exam to add, or suggests one that isn't on it. */
export function TeachingItemPicker({
  id,
  label,
  noun,
  options,
  chosen,
  onAdd,
  allowSuggest = true,
}: TeachingItemPickerProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const highlightedRef = useRef<HTMLButtonElement>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const available = options.filter((option) => !chosen.some((item) => sameItem(item, option)));
  const search = query.replace(/\s+/g, " ").trim().toLowerCase();
  const matches = available.filter((option) => option.name.toLowerCase().includes(search));
  const showList = open && matches.length > 0;
  const listId = `${id}-listbox`;

  useEffect(() => {
    // jsdom has no scrollIntoView.
    highlightedRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [highlighted]);

  function closeList() {
    setOpen(false);
    setHighlighted(-1);
  }

  function choose(item: ItemDraft) {
    onAdd(item);
    setQuery("");
    closeList();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setHighlighted(Math.min(highlighted + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted(Math.max(highlighted - 1, 0));
    } else if (event.key === "Enter") {
      // Enter adds the highlighted item instead of saving the whole form.
      event.preventDefault();
      if (showList && matches[highlighted]) choose(matches[highlighted]);
    } else if (event.key === "Escape") {
      closeList();
    }
  }

  function close() {
    setSuggesting(false);
    setName("");
    setQuery("");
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
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <FormField label={label} htmlFor={id} className="flex-1">
          <div className="relative">
            <Input
              id={id}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showList}
              aria-controls={listId}
              aria-activedescendant={
                showList && highlighted >= 0 ? `${id}-option-${highlighted}` : undefined
              }
              autoComplete="off"
              maxLength={MAX_CATALOG_NAME}
              placeholder={`Search ${noun}s…`}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
                setHighlighted(event.target.value.trim() ? 0 : -1);
              }}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onBlur={closeList}
              onKeyDown={handleKeyDown}
            />
            {showList && (
              <ul
                id={listId}
                role="listbox"
                aria-label={label}
                // Keeps focus in the field, so the list is still open when the click lands.
                onMouseDown={(event) => event.preventDefault()}
                className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-panel border border-slate-200 bg-white shadow-lg"
              >
                {matches.map((option, index) => (
                  <li key={option.id ?? option.name} role="presentation">
                    <button
                      ref={index === highlighted ? highlightedRef : undefined}
                      id={`${id}-option-${index}`}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={index === highlighted}
                      onClick={() => choose(option)}
                      onMouseEnter={() => setHighlighted(index)}
                      className={`block w-full break-words px-3 py-2 text-left text-sm text-slate-900 hover:bg-slate-50 mobile:min-h-11 ${
                        index === highlighted ? "bg-brand-50" : ""
                      }`}
                    >
                      {option.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </FormField>
        {allowSuggest && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setName(query);
              setSuggesting(true);
            }}
          >
            Suggest {noun === "exam" ? "an exam" : "a subject"}
          </Button>
        )}
      </div>
      <p role="status" className="text-sm text-slate-500">
        {search && matches.length === 0 && (
          <span className="mt-1 block">
            No matching {noun}s.{allowSuggest && " You can suggest it instead."}
          </span>
        )}
      </p>
    </div>
  );
}
