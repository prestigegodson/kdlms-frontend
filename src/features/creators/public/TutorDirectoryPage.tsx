import { Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import { searchTutors, type TutorCardData, type TutorSearch } from "@/api/publicTutors";
import { getTutorFilters, LEARNER_LEVELS, type TutorFilters } from "@/api/teaching";
import type { Page } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FormField } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { defaultTimezone } from "@/features/creators/creatorProfileDefaults";
import { TutorCard } from "@/features/creators/public/TutorCard";
import { countryName, timezoneLabel } from "@/features/creators/teachingDisplay";
import { DAYS, formatMinutes } from "@/features/virtualclass/scheduleUtils";
import { usePageParam } from "@/hooks/usePageParam";

interface Option {
  value: string;
  label: string;
}

const LEVEL_OPTIONS: Option[] = LEARNER_LEVELS.map(({ value, label, ages }) => ({
  value,
  label: `${label} (${ages})`,
}));
const DAY_OPTIONS: Option[] = DAYS.map(({ value, label }) => ({ value: String(value), label }));
const HALF_HOURS: Option[] = Array.from({ length: 48 }, (_, index) => {
  const time = formatMinutes(index * 30);
  return { value: time, label: time };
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
  const [searchParams, setSearchParams] = useSearchParams();
  const [pageParam, setPageIndex] = usePageParam();
  const pageIndex = Math.max(0, Math.floor(pageParam));
  const [settled, setSettled] = useState<Settled | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filters, setFilters] = useState<TutorFilters | null>(null);
  const [filtersFailed, setFiltersFailed] = useState(false);
  const [filtersReloadKey, setFiltersReloadKey] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [clearCount, setClearCount] = useState(0);

  const search = readSearch(searchParams);
  const searchJson = JSON.stringify(search);
  const key = `${searchJson}|${pageIndex}|${reloadKey}`;
  const { q, timezone, ...others } = search;
  const otherCount = Object.values(others).filter(Boolean).length;
  const filtered = Boolean(q) || otherCount > 0;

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
  function change(changes: Record<string, string>, replace = false) {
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

  const clearButton = (
    <Button type="button" variant="secondary" onClick={clear}>
      Clear filters
    </Button>
  );

  function results() {
    if (settled?.key !== key) {
      return (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"
        >
          <Spinner /> Loading tutors…
        </div>
      );
    }
    if (settled.kind === "error") {
      return (
        <div className="space-y-4">
          <ErrorState
            message={settled.message}
            onRetry={() => setReloadKey((current) => current + 1)}
          />
          {filtered && clearButton}
        </div>
      );
    }
    const { page } = settled;
    if (page.totalElements === 0) {
      return filtered ? (
        <EmptyState
          icon={Search}
          title="No tutors match"
          description="Try removing a filter or two."
          action={clearButton}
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
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {page.content.map((tutor) => (
            <li key={tutor.handle} className="min-w-0">
              <TutorCard tutor={tutor} />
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

  const named = (items: { id: string; name: string }[] | undefined): Option[] | null =>
    items ? items.map(({ id, name }) => ({ value: id, label: name })) : null;

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-2xl font-semibold text-slate-900 sm:text-3xl">
        Find a tutor
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Search by subject, exam, level, and when tutors are usually available.
      </p>

      <Card className="mt-6">
        <SearchInput
          key={`q-${clearCount}`}
          value={searchParams.get("q") ?? ""}
          onChange={(value) => change({ q: value }, true)}
          placeholder="Search by name"
        />
        <Button
          type="button"
          variant="secondary"
          className="mt-3 w-full md:hidden"
          aria-expanded={filtersOpen}
          aria-controls="tutor-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {otherCount > 0 ? `Filters (${otherCount})` : "Filters"}
        </Button>

        <div id="tutor-filters" className={`mt-4 ${filtersOpen ? "" : "mobile:hidden"}`}>
          {filtersFailed && (
            <div className="mb-4">
              <ErrorState
                message="We couldn't load the subjects, exams and countries."
                onRetry={retryFilters}
              />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <FilterSelect
              id="tutor-subject"
              label="Subject"
              any="Any subject"
              value={search.subjectId}
              options={named(filters?.subjects)}
              onChange={(value) => change({ subjectId: value })}
            />
            <FilterSelect
              id="tutor-level"
              label="Level"
              any="Any level"
              value={search.level}
              options={LEVEL_OPTIONS}
              onChange={(value) => change({ level: value })}
            />
            <FilterSelect
              id="tutor-exam"
              label="Exam"
              any="Any exam"
              value={search.examId}
              options={named(filters?.exams)}
              onChange={(value) => change({ examId: value })}
            />
            <FilterSelect
              id="tutor-day"
              label="Day"
              any="Any day"
              value={search.day && String(search.day)}
              options={DAY_OPTIONS}
              onChange={(value) => change(value ? { day: value } : { day: "", time: "" })}
            />
            <FilterSelect
              id="tutor-time"
              label="Time"
              any={search.day ? "Any time" : "Choose a day first"}
              value={search.time}
              options={HALF_HOURS}
              disabled={!search.day}
              onChange={(value) => change({ time: value })}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Times are in your timezone, {timezoneLabel(timezone)}. Hours are when tutors are usually
            available, so check with the tutor.
          </p>

          <label className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-slate-700 mobile:min-h-11">
            <Checkbox
              checked={Boolean(search.inPerson)}
              onChange={(event) =>
                change(
                  event.target.checked
                    ? { inPerson: "true" }
                    : { inPerson: "", country: "", place: "" },
                )
              }
            />
            Teaches in person
          </label>
          {search.inPerson && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <FilterSelect
                id="tutor-country"
                label="Country"
                any="Any country"
                value={search.country}
                options={
                  filters &&
                  filters.countries
                    .map((code) => ({ value: code, label: countryName(code) }))
                    .sort((a, b) => a.label.localeCompare(b.label))
                }
                onChange={(value) => change({ country: value })}
              />
              <FormField label="City or state/region" htmlFor="tutor-place">
                <SearchInput
                  key={`place-${clearCount}`}
                  id="tutor-place"
                  value={searchParams.get("place") ?? ""}
                  onChange={(value) => change({ place: value }, true)}
                />
              </FormField>
            </div>
          )}
          {filtered && <div className="mt-4">{clearButton}</div>}
        </div>
      </Card>

      <section aria-label="Tutors" className="mt-6">
        {results()}
      </section>

      <p className="mt-12 text-center text-sm text-slate-500">
        Teach online?{" "}
        <Link to="/tutors/signup" className="font-medium text-brand-500 hover:text-brand-600">
          Sign up as a tutor
        </Link>
      </p>
    </main>
  );
}

interface FilterSelectProps {
  id: string;
  label: string;
  /** The choice that leaves this filter off. */
  any: string;
  value: string | undefined;
  /** Null until loaded. */
  options: Option[] | null;
  disabled?: boolean;
  onChange: (value: string) => void;
}

function FilterSelect({
  id,
  label,
  any,
  value = "",
  options,
  disabled,
  onChange,
}: FilterSelectProps) {
  // A shared link can hold a choice that isn't offered; showing "Any" would hide that it applies.
  const unlisted = value !== "" && !options?.some((option) => option.value === value);
  return (
    <FormField label={label} htmlFor={id}>
      <Select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{any}</option>
        {unlisted && (
          <option value={value}>
            {id === "tutor-time" ? value : options ? "No longer listed" : "Selected"}
          </option>
        )}
        {options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </FormField>
  );
}
