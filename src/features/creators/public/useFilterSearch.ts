import { type KeyboardEvent, useState } from "react";
import { type FilterField, matchOptions } from "@/features/creators/public/filterOptions";

/** The typed text, matches and keyboard highlight behind a searchable filter. */
export function useFilterSearch(field: FilterField, onPick: (value: string) => void) {
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(-1);
  const matches = matchOptions(field.options ?? [], query);
  if (!query.trim() && field.value) {
    matches.unshift({ option: { value: "", label: field.any }, at: 0 });
  }
  const listId = `${field.id}-listbox`;

  function search(text: string) {
    setQuery(text);
    setHighlighted(text.trim() ? 0 : -1);
  }

  /** Arrows move the highlight and Enter picks it. */
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted(Math.min(highlighted + 1, matches.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted(Math.max(highlighted - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const match = matches[highlighted];
      if (match) onPick(match.option.value);
    }
  }

  return {
    query,
    search,
    handleKeyDown,
    listId,
    activeId: matches[highlighted] ? `${listId}-${highlighted}` : undefined,
    list: { field, matches, query, highlighted, listId, onPick },
  };
}
