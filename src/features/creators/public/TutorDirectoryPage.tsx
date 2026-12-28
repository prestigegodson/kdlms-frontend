import { ListFilter, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import { searchTutors, type TutorCardData, type TutorSearch } from "@/api/publicTutors";
import { getTutorFilters, LEARNER_LEVELS, type TutorFilters } from "@/api/teaching";
import type { Page } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FormField } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { defaultTimezone } from "@/features/creators/creatorProfileDefaults";
import { FilterCombobox } from "@/features/creators/public/FilterCombobox";
import type {
  FilterChanges,
  FilterField,
  FilterOption,
} from "@/features/creators/public/filterOptions";
import heroPhoto from "@/features/creators/public/find-a-tutor.jpg";
import { TutorCard } from "@/features/creators/public/TutorCard";
import { TutorFilterSheet } from "@/features/creators/public/TutorFilterSheet";
import { clockTime, countryName, timezoneLabel } from "@/features/creators/teachingDisplay";
import { DAYS, formatMinutes, toMinutes } from "@/features/virtualclass/scheduleUtils";
import { MOBILE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { usePageParam } from "@/hooks/usePageParam";
import { useAuthStore } from "@/stores/authStore";

const LEVEL_OPTIONS: FilterOption[] = LEARNER_LEVELS.map(({ value, label }) => ({ value, label }));
const DAY_OPTIONS: FilterOption[] = DAYS.map(({ value, label }) => ({
  value: String(value),
  label,
}));
const HALF_HOURS: FilterOption[] = Array.from({ length: 48 }, (_, index) => {
  const time = formatMinutes(index * 30);
  return { value: time, label: clockTime(index * 30), keywords: [time] };
});

/** The filters in the URL. Ones that mean nothing without another (time, country, place) are dropped. */
function readSearch(params: URLSearchParams): TutorSearch {
  const text = (name: string) => params.get(name)?.trim() || undefined;
  const day = DAYS.find(({ value }) => String(value) === params.get("day"))?.value;
  const time = text("time");
  const inPerson = params.get("inPerson") === "true";
  return {
    q: text("q"),
    subjectId: text("subjectId"),
    level: LEARNER_LEVELS.find(({ value }) => value === params.get("level"))?.value,
    examId: text("examId"),
    day,
    time: day && time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : undefined,
    timezone: defaultTimezone(),
    inPerson: inPerson || undefined,
    country: inPerson ? text("country") : undefined,
    place: inPerson ? text("place") : undefined,
  };
}

/** A finished search, tagged with what it was for - any other search reads as still loading. */
type Settled = { key: string } & (
  { kind: "loaded"; page: Page<TutorCardData> } | { kind: "error"; message: string }
);

/** The public list of tutors (`/tutors`) - open to anyone, no login. The URL holds every filter. */
export function TutorDirectoryPage() {
  const user = useAuthStore((state) => state.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [pageParam, setPageIndex] = usePageParam();
  const pageIndex = Math.max(0, Math.floor(pageParam));
  const [settled, setSettled] = useState<Settled | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState<TutorFilters | null>(null);
  const [filtersFailed, setFiltersFailed] = useState(false);
  const [filtersReloadKey, setFiltersReloadKey] = useState(0);
  /** The mobile sheet, and the field it opens straight into. */
  const [sheet, setSheet] = useState<{ fieldId: string | null } | null>(null);
  const [clearCount, setClearCount] = useState(0);
  const mobile = useMediaQuery(MOBILE_QUERY);

  const search = readSearch(searchParams);
  const searchJson = JSON.stringify(search);
  const key = `${searchJson}|${pageIndex}|${reloadKey}`;

  // SearchInput's debounce can call back from an older render, so changes start from the latest URL.
  const latestParams = useRef(searchParams);
  useEffect(() => {
    latestParams.current = searchParams;
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    searchTutors(JSON.parse(searchJson) as TutorSearch, pageIndex)
      .then((page) => {
        if (!cancelled) setSettled({ key, kind: "loaded", page });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = getErrorMessage(error, "We couldn't load the tutors.");
          setSettled({ key, kind: "error", message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key, searchJson, pageIndex]);

  useEffect(() => {
    let cancelled = false;
    getTutorFilters()
      .then((loaded) => {
        if (!cancelled) setFilters(loaded);
      })
      .catch(() => {
        if (!cancelled) setFiltersFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [filtersReloadKey]);

  // Waits for the first results, because RootLayout sets its own title on mount, after this page.
  const ready = settled !== null;
  useEffect(() => {
    if (!ready) return;
    const previous = document.title;
    document.title = "Find a tutor — KDLMS";
    return () => {
      document.title = previous;
    };
  }, [ready]);

  /** Applies filter changes ("" removes one) and returns to page 1. */
  function change(changes: FilterChanges, replace = false) {
    const next = new URLSearchParams(latestParams.current);
    next.delete("page");
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    latestParams.current = next;
    setSearchParams(next, { replace });
  }

  function clear() {
    const next = new URLSearchParams();
    latestParams.current = next;
    setSearchParams(next);
    // Remounts the text fields, dropping anything typed but not yet searched for.
    setClearCount((count) => count + 1);
  }

  function retryFilters() {
    setFiltersFailed(false);
    setFiltersReloadKey((current) => current + 1);
  }

  const named = (items: { id: string; name: string }[] | undefined): FilterOption[] | null =>
    items ? items.map(({ id, name }) => ({ value: id, label: name })) : null;

  const subjectField = filterField({
    id: "tutor-subject",
    label: "Subject",
    any: "Any subject",
    searchLabel: "Search subjects",
    value: search.subjectId,
    options: named(filters?.subjects),
    changes: (value) => ({ subjectId: value }),
  });
  const examField = filterField({
    id: "tutor-exam",
    label: "Exam",
    any: "Any exam",
    searchLabel: "Search exams",
    value: search.examId,
    options: named(filters?.exams),
    changes: (value) => ({ examId: value }),
  });
  const fields = [
    subjectField,
    filterField({
      id: "tutor-level",
      label: "Level",
      any: "Any level",
      searchLabel: "Search levels",
      value: search.level,
      options: LEVEL_OPTIONS,
      changes: (value) => ({ level: value }),
    }),
    examField,
    filterField({
      id: "tutor-day",
      label: "Day",
      any: "Any day",
      searchLabel: "Search days",
      value: search.day && String(search.day),
      options: DAY_OPTIONS,
      changes: (value): FilterChanges => (value ? { day: value } : { day: "", time: "" }),
    }),
    filterField({
      id: "tutor-time",
      label: "Time",
      any: search.day ? "Any time" : "Choose a day first",
      searchLabel: "Search times",
      value: search.time,
      valueLabel: search.time && clockTime(toMinutes(search.time)),
      options: HALF_HOURS,
      disabled: !search.day,
      changes: (value) => ({ time: value }),
    }),
  ];
  const countryField = filterField({
    id: "tutor-country",
    label: "Country",
    any: "Any country",
    searchLabel: "Search countries",
    value: search.country,
    valueLabel: search.country && countryName(search.country),
    options:
      search.inPerson && filters
        ? filters.countries
            .map((code) => ({ value: code, label: countryName(code) }))
            .sort((a, b) => a.label.localeCompare(b.label))
        : null,
    changes: (value) => ({ country: value, place: "" }),
  });

  const inPersonOff = { inPerson: "", country: "", place: "" };
  function setInPerson(checked: boolean) {
    change(checked ? { inPerson: "true" } : inPersonOff);
  }

  /** Every filter in use, with the changes that remove it. */
  const active: { id: string; label: string; changes: FilterChanges }[] = [
    ...fields
      .filter((field) => field.value)
      .map((field) => ({ id: field.id, label: field.valueLabel, changes: field.changes("") })),
    { id: "in-person", label: search.inPerson ? "In person" : "", changes: inPersonOff },
    { id: "country", label: countryField.valueLabel, changes: countryField.changes("") },
    { id: "place", label: search.place ?? "", changes: { place: "" } },
    { id: "q", label: search.q ? `“${search.q}”` : "", changes: { q: "" } },
  ].filter(({ label }) => label);
  const filtered = active.length > 0;

  const subjectName = subjectField.options?.find(({ value }) => value === search.subjectId)?.label;
  const examName = examField.options?.find(({ value }) => value === search.examId)?.label;
  const current = settled?.key === key ? settled : null;
  const total = current?.kind === "loaded" ? current.page.totalElements : null;

  function heading(): string {
    if (!current) return "Loading tutors…";
    if (total === null) return "Tutors";
    if (total === 0) return "No tutors found";
    const area = search.place ?? (search.country && countryField.valueLabel);
    const where = area ? ` in ${area}` : search.inPerson ? ", in person" : "";
    return `${total} ${subjectName ? `${subjectName} ` : ""}${total === 1 ? "tutor" : "tutors"}${where}`;
  }

  const timezoneNote = `Times are in your timezone, ${timezoneLabel(search.timezone)}. Hours are when tutors are usually available, so check with the tutor.`;

  const removeButtons = (
    <div className="-mb-2 -mr-2 flex flex-wrap justify-center">
      {active.map(({ id, label, changes }) => (
        <Button
          key={id}
          type="button"
          variant="secondary"
          aria-label={`Remove ${label}`}
          onClick={() => change(changes)}
          className="mb-2 mr-2 min-h-11 max-w-full"
        >
          <X className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{label}</span>
        </Button>
      ))}
    </div>
  );

  function results() {
    if (!current) {
      return (
        <div className="flex justify-center py-16 text-slate-500">
          <Spinner />
        </div>
      );
    }
    if (current.kind === "error") {
      return (
        <ErrorState message={current.message} onRetry={() => setReloadKey((count) => count + 1)} />
      );
    }
    const { page } = current;
    if (page.totalElements === 0) {
      return filtered ? (
        <EmptyState
          icon={Search}
          title="No tutors match these filters"
          description="Try removing one."
          action={removeButtons}
        />
      ) : (
        <EmptyState
          icon={Search}
          title="No tutors listed yet"
          description="Please check back soon."
        />
      );
    }
    if (page.content.length === 0) {
      return (
        <EmptyState
          icon={Search}
          title="There are no tutors on this page"
          action={
            <Button type="button" variant="secondary" onClick={() => setPageIndex(0)}>
              Go to the first page
            </Button>
          }
        />
      );
    }
    return (
      <>
        <ul className="grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3">
          {page.content.map((tutor) => (
            <li key={tutor.handle} className="min-w-0">
              <TutorCard
                tutor={tutor}
                search={{
                  subject: subjectName,
                  exam: examName,
                  day: search.day,
                  timezone: search.timezone,
                }}
              />
            </li>
          ))}
        </ul>
        <Pagination
          page={page}
          onPageChange={(next) => {
            setPageIndex(next);
            window.scrollTo(0, 0);
          }}
          className="mt-6"
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white px-4 md:static md:px-6">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between md:h-16">
          <div className="flex items-center">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <span className="ml-2.5 font-display text-lg font-medium text-brand-800">KDLMS</span>
          </div>
          {!user && (
            <Link
              to="/login"
              className="flex h-11 items-center px-1 text-sm font-medium text-brand-500 md:h-10 md:rounded-control md:border md:border-slate-300 md:px-4 md:text-slate-900 md:hover:border-brand-200 md:hover:bg-brand-50"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>

      <div
        className="relative h-[148px] overflow-hidden bg-brand-50 md:h-[248px]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(to bottom, transparent 0, transparent 39px, var(--color-brand-100) 39px, var(--color-brand-100) 40px)",
        }}
      >
        <img
          src={heroPhoto}
          alt=""
          className="absolute right-0 top-0 h-full w-[38%] object-cover object-[58%_60%] md:hidden lg:block lg:w-1/2"
        />
        <div className="relative px-4 pt-4 md:px-6 md:pt-12">
          <div className="mx-auto max-w-7xl">
            <div className="w-[56%] md:w-auto">
              <h1 className="font-display text-3xl font-medium text-slate-900 md:leading-10">
                Find a tutor
              </h1>
              <p className="mt-0.5 text-sm text-slate-700 md:mt-0 md:leading-10">
                Search by subject, exam, level, and when tutors are usually available.
              </p>
            </div>
          </div>
        </div>
      </div>

      {mobile && (
        <div className="sticky top-14 z-10 flex border-b border-slate-200 bg-white px-4 py-3">
          <button
            type="button"
            aria-label={`Subject: ${subjectField.valueLabel || subjectField.any}`}
            onClick={() => setSheet({ fieldId: subjectField.id })}
            className="flex h-12 min-w-0 flex-1 items-center rounded-control border border-slate-300 bg-white px-3.5 text-left text-base text-slate-900"
          >
            <Search
              className="mr-2.5 h-[18px] w-[18px] shrink-0 text-slate-500"
              aria-hidden="true"
            />
            <span className="truncate">{subjectField.valueLabel || subjectField.any}</span>
          </button>
          <Button
            type="button"
            variant="secondary"
            className="ml-2 h-12"
            aria-label={filtered ? `Filters (${active.length})` : undefined}
            onClick={() => setSheet({ fieldId: null })}
          >
            <ListFilter className="h-4 w-4" aria-hidden="true" />
            Filters
            {filtered && (
              <span className="h-5 min-w-[20px] rounded-full bg-brand-500 px-1 text-center text-xs leading-5 text-white">
                {active.length}
              </span>
            )}
          </Button>
        </div>
      )}

      <main className="px-4 pb-16 md:px-6">
        <div className="mx-auto max-w-7xl">
          {!mobile && (
            <div
              role="search"
              aria-label="Filter tutors"
              className="relative z-10 -mt-16 rounded-card border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
                {fields.map((field) => (
                  <FilterCombobox key={field.id} field={field} onChange={change} />
                ))}
              </div>
              <p className="mt-2.5 text-xs text-slate-500">{timezoneNote}</p>
              <div className="mt-5 grid items-end gap-4 border-t border-slate-100 pt-5 md:grid-cols-3 lg:grid-cols-5">
                <div className="[&>div]:flex-row-reverse [&>div]:justify-end">
                  <Switch
                    label="Teaches in person"
                    checked={Boolean(search.inPerson)}
                    onChange={setInPerson}
                  />
                </div>
                {search.inPerson && (
                  <>
                    <FilterCombobox field={countryField} onChange={change} />
                    <FormField label="City or state/region" htmlFor="tutor-place">
                      <SearchInput
                        key={`place-${clearCount}`}
                        id="tutor-place"
                        value={search.place ?? ""}
                        onChange={(value) => change({ place: value }, true)}
                        placeholder="Any city or state"
                        className="[&_input]:h-11 [&_input]:placeholder:text-slate-500"
                      />
                    </FormField>
                  </>
                )}
                <FormField
                  label="Tutor name"
                  htmlFor="tutor-name"
                  className={
                    search.inPerson ? "md:col-span-3 lg:col-span-2" : "md:col-span-2 lg:col-span-4"
                  }
                >
                  <SearchInput
                    key={`q-${clearCount}`}
                    id="tutor-name"
                    value={search.q ?? ""}
                    onChange={(value) => change({ q: value }, true)}
                    placeholder="Search by name"
                    className="[&_input]:h-11 [&_input]:placeholder:text-slate-500"
                  />
                </FormField>
              </div>
            </div>
          )}

          {filtersFailed && (
            <div className="mt-4">
              <ErrorState
                message="We couldn't load the subjects, exams and countries."
                onRetry={retryFilters}
              />
            </div>
          )}

          {mobile && filtered && (
            <ul aria-label="Filters in use" className="-mr-2 flex flex-wrap pt-3">
              {active.map(({ id, label, changes }) => (
                <li key={id} className="mr-2 min-w-0 max-w-full">
                  <button
                    type="button"
                    aria-label={`Remove ${label}`}
                    onClick={() => change(changes)}
                    className="flex h-11 max-w-full items-center"
                  >
                    <span className="flex h-8 min-w-0 items-center rounded-full bg-brand-50 pl-3 pr-2.5 text-sm font-medium text-brand-800">
                      <span className="truncate">{label}</span>
                      <X className="ml-1.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <section aria-label="Tutors">
            <div className="mb-3 mt-3 flex items-center justify-between md:mb-4 md:mt-8 md:min-h-[40px]">
              <h2
                aria-live="polite"
                className="min-w-0 break-words font-display text-lg font-medium text-slate-900"
              >
                {heading()}
              </h2>
              {!mobile && filtered && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={clear}
                  className="ml-3 h-10 shrink-0"
                >
                  Clear filters
                </Button>
              )}
            </div>
            {total === 0 ? <div className="rounded-card bg-white">{results()}</div> : results()}
          </section>

          <p className="mt-12 text-center text-sm text-slate-500">
            Teach online?{" "}
            <Link to="/tutors/signup" className="font-medium text-brand-500 hover:text-brand-600">
              Sign up as a tutor
            </Link>
          </p>
          <ThemeSwitcher className="mx-auto mt-6" />
        </div>
      </main>

      {mobile && sheet && (
        <TutorFilterSheet
          fields={fields}
          countryField={countryField}
          initialFieldId={sheet.fieldId}
          name={search.q ?? ""}
          place={search.place ?? ""}
          inPerson={Boolean(search.inPerson)}
          timezoneNote={timezoneNote}
          total={total}
          onChange={change}
          onTextChange={(changes) => change(changes, true)}
          onInPersonChange={setInPerson}
          onClear={clear}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

/** Fills in what a filter's value is called. */
function filterField({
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
