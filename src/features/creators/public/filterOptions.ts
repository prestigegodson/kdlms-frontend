export interface FilterOption {
  value: string;
  label: string;
  /** Other words that find it, lower case. */
  keywords?: string[];
}

export type FilterChanges = Record<string, string>;

/** One searchable filter, shown as a dropdown on desktop and as a row in the mobile sheet. */
export interface FilterField {
  id: string;
  label: string;
  /** The choice that leaves this filter off. */
  any: string;
  searchLabel: string;
  value: string;
  /** What the value is called, or "" when the filter is off. */
  valueLabel: string;
  /** Null until loaded. */
  options: FilterOption[] | null;
  disabled?: boolean;
  /** The URL parameters that choosing a value changes; "" removes one. */
  changes: (value: string) => FilterChanges;
}

/** Fills in what a filter's value is called. */
export function filterField({
  value = "",
  valueLabel,
  ...field
}: Omit<FilterField, "value" | "valueLabel"> & {
  value?: string;
  valueLabel?: string;
}): FilterField {
  // A shared link can hold a choice that isn't offered; showing "Any" would hide that it applies.
  const label =
    valueLabel ??
    field.options?.find((option) => option.value === value)?.label ??
    (field.options ? "No longer listed" : "Selected");
  return { ...field, value, valueLabel: value && label };
}

/** Everyday names that aren't part of the listed one. */
const ALIASES: Record<string, string[]> = {
  Mathematics: ["maths"],
  "Further Mathematics": ["maths"],
  "Computer Science": ["ict"],
  "Early years": ["nursery", "preschool"],
  "Junior secondary": ["jss"],
  "Senior secondary": ["sss"],
  "United Kingdom": ["uk", "england"],
  "United States": ["usa", "america"],
};

export interface OptionMatch {
  option: FilterOption;
  /** Where the search text is in the label; -1 when only a keyword matched. */
  at: number;
}

/** Labels starting with the text come first, then labels containing it, then keyword matches. */
export function matchOptions(options: FilterOption[], query: string): OptionMatch[] {
  const text = query.trim().toLowerCase();
  if (!text) return options.map((option) => ({ option, at: 0 }));
  const matches = options
    .map((option) => ({ option, at: option.label.toLowerCase().indexOf(text) }))
    .filter(
      ({ option, at }) =>
        at >= 0 ||
        [...(ALIASES[option.label] ?? []), ...(option.keywords ?? [])].some((word) =>
          word.startsWith(text),
        ),
    );
  return [
    ...matches.filter(({ at }) => at === 0),
    ...matches.filter(({ at }) => at > 0),
    ...matches.filter(({ at }) => at < 0),
  ];
}
