import { useEffect, useRef } from "react";
import type { FilterField, OptionMatch } from "@/features/creators/public/filterOptions";

interface FilterOptionListProps {
  field: FilterField;
  matches: OptionMatch[];
  query: string;
  highlighted: number;
  listId: string;
  onPick: (value: string) => void;
  className?: string;
}

export function FilterOptionList({
  field,
  matches,
  query,
  highlighted,
  listId,
  onPick,
  className = "",
}: FilterOptionListProps) {
  const highlightedRef = useRef<HTMLButtonElement>(null);
  const length = query.trim().length;

  useEffect(() => {
    // jsdom has no scrollIntoView.
    highlightedRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [highlighted]);

  return (
    <div
      // Keeps focus in the search box, so the list is still open when the click lands.
      onMouseDown={(event) => event.preventDefault()}
      className={className}
    >
      <div id={listId} role="listbox" aria-label={field.label}>
        {matches.map(({ option, at }, index) => {
          const bold = length > 0 && at >= 0;
          const selected = option.value !== "" && option.value === field.value;
          return (
            <button
              key={option.value}
              ref={index === highlighted ? highlightedRef : undefined}
              id={`${listId}-${index}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={selected}
              onClick={() => onPick(option.value)}
              className={`block min-h-[40px] w-full break-words rounded-control px-2.5 py-2 text-left text-sm mobile:min-h-[48px] mobile:px-3 mobile:text-base ${
                index === highlighted ? "bg-brand-50" : "hover:bg-slate-100"
              } ${selected ? "font-medium text-brand-800" : "text-slate-700"}`}
            >
              {bold ? (
                <>
                  {option.label.slice(0, at)}
                  <strong className="font-semibold text-brand-600">
                    {option.label.slice(at, at + length)}
                  </strong>
                  {option.label.slice(at + length)}
                </>
              ) : (
                option.label
              )}
            </button>
          );
        })}
      </div>
      <p role="status" className="text-sm text-slate-500">
        {matches.length === 0 && (
          <span className="block p-2.5">
            {field.options === null
              ? "These choices haven't loaded yet."
              : `Nothing matches “${query.trim()}”. Check the spelling or try a shorter word.`}
          </span>
        )}
      </p>
    </div>
  );
}
