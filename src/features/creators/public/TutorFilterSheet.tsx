import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/Switch";
import { FilterOptionList } from "@/features/creators/public/FilterOptionList";
import type { FilterChanges, FilterField } from "@/features/creators/public/filterOptions";
import { useFilterSearch } from "@/features/creators/public/useFilterSearch";

interface TutorFilterSheetProps {
  fields: FilterField[];
  countryField: FilterField;
  /** The field to open straight into, by id. */
  initialFieldId: string | null;
  name: string;
  place: string;
  inPerson: boolean;
  timezoneNote: string;
  /** Null while the search is running. */
  total: number | null;
  onChange: (changes: FilterChanges) => void;
  onTextChange: (changes: FilterChanges) => void;
  onInPersonChange: (inPerson: boolean) => void;
  onClear: () => void;
  onClose: () => void;
}

/** Every filter on a phone: a list of rows, each opening a searchable list of choices. */
export function TutorFilterSheet({
  fields,
  countryField,
  initialFieldId,
  name,
  place,
  inPerson,
  timezoneNote,
  total,
  onChange,
  onTextChange,
  onInPersonChange,
  onClear,
  onClose,
}: TutorFilterSheetProps) {
  const [pickingId, setPickingId] = useState(initialFieldId);
  const [lastPickedId, setLastPickedId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState(name);
  const [placeDraft, setPlaceDraft] = useState(place);
  const picking = [...fields, countryField].find((field) => field.id === pickingId);
  const edited = nameDraft.trim() !== name || placeDraft.trim() !== place;

  /** Typed text is applied when leaving a field or closing, not on every key. */
  function applyText() {
    const changes: FilterChanges = {};
    if (nameDraft.trim() !== name) changes.q = nameDraft.trim();
    if (inPerson && placeDraft.trim() !== place) changes.place = placeDraft.trim();
    if (Object.keys(changes).length > 0) onTextChange(changes);
  }

  function close() {
    applyText();
    onClose();
  }

  function backToFilters() {
    setLastPickedId(pickingId);
    setPickingId(null);
  }

  function pick(field: FilterField, value: string) {
    if (value !== field.value) {
      onChange(field.changes(value));
      if (field === countryField) setPlaceDraft("");
    }
    backToFilters();
  }

  const row = (field: FilterField) => (
    <button
      key={field.id}
      type="button"
      // Returning from a field's choices puts focus back on its row.
      autoFocus={field.id === lastPickedId}
      disabled={field.disabled}
      onClick={() => setPickingId(field.id)}
      className="flex min-h-[52px] w-full items-center border-b border-slate-100 px-6 py-1.5 text-left text-base"
    >
      <span className="shrink-0 font-medium text-slate-900">{field.label}</span>
      <span
        className={`ml-3 min-w-0 flex-1 break-words text-right ${
          field.valueLabel ? "text-slate-900" : "text-slate-500"
        }`}
      >
        {field.valueLabel || field.any}
      </span>
      <ChevronRight className="ml-3 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
    </button>
  );

  return (
    <Modal open onClose={close} title={picking ? picking.label : "Filters"}>
      {picking ? (
        <FilterPicker
          key={picking.id}
          field={picking}
          onPick={(value) => pick(picking, value)}
          onBack={backToFilters}
        />
      ) : (
        <>
          <FormField label="Tutor name" htmlFor="tutor-name">
            <Input
              id="tutor-name"
              type="search"
              placeholder="Search by name"
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={applyText}
              className="h-12"
            />
          </FormField>
          <div className="-mx-6 mt-3">
            {fields.map(row)}
            <div className="border-b border-slate-100 px-6 py-1">
              <Switch
                label="Teaches in person"
                checked={inPerson}
                onChange={(checked) => {
                  setPlaceDraft("");
                  onInPersonChange(checked);
                }}
              />
            </div>
            {inPerson && row(countryField)}
          </div>
          {inPerson && (
            <FormField label="City or state/region" htmlFor="tutor-place" className="mt-3">
              <Input
                id="tutor-place"
                type="search"
                placeholder="Any city or state"
                value={placeDraft}
                onChange={(event) => setPlaceDraft(event.target.value)}
                onBlur={applyText}
                className="h-12"
              />
            </FormField>
          )}
          <p className="py-3 text-xs text-slate-500">{timezoneNote}</p>
          <div
            data-sheet-dock
            className="sticky bottom-0 -mx-6 flex border-t border-slate-200 bg-white px-6 py-3"
          >
            <Button
              type="button"
              variant="secondary"
              className="h-12"
              onClick={() => {
                setNameDraft("");
                setPlaceDraft("");
                onClear();
              }}
            >
              Clear filters
            </Button>
            <Button type="button" className="ml-2 h-12 flex-1" onClick={close}>
              {edited || total === null
                ? "Show tutors"
                : total === 0
                  ? "No tutors match"
                  : `Show ${total} ${total === 1 ? "tutor" : "tutors"}`}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

interface FilterPickerProps {
  field: FilterField;
  onPick: (value: string) => void;
  onBack: () => void;
}

function FilterPicker({ field, onPick, onBack }: FilterPickerProps) {
  const { query, search, handleKeyDown, listId, activeId, list } = useFilterSearch(field, onPick);
  return (
    <div className="min-h-[60vh]">
      <div className="sticky top-0 z-10 -mx-6 flex items-center border-b border-slate-200 bg-white px-4 pb-3">
        <button
          type="button"
          aria-label="Back to filters"
          onClick={onBack}
          className="mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-slate-700 hover:bg-slate-100"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-[15px] h-[18px] w-[18px] text-slate-500"
            aria-hidden="true"
          />
          <Input
            role="combobox"
            aria-label={field.searchLabel}
            aria-autocomplete="list"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={activeId}
            autoComplete="off"
            autoFocus
            placeholder={field.searchLabel}
            value={query}
            onChange={(event) => search(event.target.value)}
            onKeyDown={handleKeyDown}
            className="h-12 pl-10 placeholder:text-slate-500"
          />
        </div>
      </div>
      <FilterOptionList {...list} className="-mx-3 pt-2" />
    </div>
  );
}
