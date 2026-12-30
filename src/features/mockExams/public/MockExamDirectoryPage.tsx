import { Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import type { MyMockExamsExam } from "@/api/mockExams";
import {
  listPublicExams,
  type PublicMock,
  type PublicMockSearch,
  searchPublicMocks,
} from "@/api/publicMockExams";
import type { Page } from "@/api/types";
import { can } from "@/auth/permissions";
import { PublicHeader } from "@/components/PublicHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { FilterCombobox } from "@/features/creators/public/FilterCombobox";
import {
  type FilterChanges,
  filterField,
  type FilterOption,
} from "@/features/creators/public/filterOptions";
import { usePageParam } from "@/hooks/usePageParam";
import { useAuthStore } from "@/stores/authStore";
import { ExamLogo } from "../components/ExamLogo";
import { learnerMockPath } from "../learnerLinks";

/** A finished search, tagged with what it was for - any other search reads as still loading. */
type Settled = { key: string } & (
  { kind: "loaded"; page: Page<PublicMock> } | { kind: "error"; message: string }
);

/** Each subject once, by name. */
function subjectOptions(exams: MyMockExamsExam[]): FilterOption[] {
  const names = new Map(exams.flatMap((exam) => exam.subjects.map(({ id, name }) => [id, name])));
  return [...names]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The public list of mock exams (`/mock-exams`) - open to anyone, no login. The URL holds every filter. */
export function MockExamDirectoryPage() {
  const learner = useAuthStore((state) => can.viewMockExams(state.user?.role));
  const signedOut = useAuthStore((state) => !state.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [pageParam, setPageIndex] = usePageParam();
  const pageIndex = Math.max(0, Math.floor(pageParam));
  const [settled, setSettled] = useState<Settled | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [exams, setExams] = useState<MyMockExamsExam[] | null>(null);
  const [examsFailed, setExamsFailed] = useState(false);
  const [examsReloadKey, setExamsReloadKey] = useState(0);

  const search: PublicMockSearch = {
    examId: searchParams.get("examId") || undefined,
    subjectId: searchParams.get("subjectId") || undefined,
    free: searchParams.get("free") === "true" || undefined,
  };
  const searchJson = JSON.stringify(search);
  const key = `${searchJson}|${pageIndex}|${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    searchPublicMocks(JSON.parse(searchJson) as PublicMockSearch, pageIndex)
      .then((page) => {
        if (!cancelled) setSettled({ key, kind: "loaded", page });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = getErrorMessage(error, "We couldn't load the mock exams.");
          setSettled({ key, kind: "error", message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key, searchJson, pageIndex]);

  useEffect(() => {
    let cancelled = false;
    listPublicExams()
      .then((loaded) => {
        if (!cancelled) setExams(loaded);
      })
      .catch(() => {
        if (!cancelled) setExamsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [examsReloadKey]);

  // Waits for the first results, because RootLayout sets its own title on mount, after this page.
  const ready = settled !== null;
  useEffect(() => {
    if (!ready) return;
    const previous = document.title;
    document.title = "Mock exams — KDLMS";
    return () => {
      document.title = previous;
    };
  }, [ready]);

  /** Applies filter changes ("" removes one) and returns to page 1. */
  function change(changes: FilterChanges) {
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    setSearchParams(next);
  }

  const chosenExam = exams?.find(({ id }) => id === search.examId);
  const examField = filterField({
    id: "mock-exam",
    label: "Exam",
    any: "Any exam",
    searchLabel: "Search exams",
    value: search.examId,
    options: exams && exams.map(({ id, name }) => ({ value: id, label: name })),
    changes: (value): FilterChanges => {
      const exam = exams?.find(({ id }) => id === value);
      // A subject the new exam doesn't have would find nothing.
      const keepsSubject = !exam || exam.subjects.some(({ id }) => id === search.subjectId);
      return keepsSubject ? { examId: value } : { examId: value, subjectId: "" };
    },
  });
  const subjectField = filterField({
    id: "mock-subject",
    label: "Subject",
    any: "Any subject",
    searchLabel: "Search subjects",
    value: search.subjectId,
    options: exams && subjectOptions(chosenExam ? [chosenExam] : exams),
    changes: (value) => ({ subjectId: value }),
  });

  /** Every filter in use, with the changes that remove it. */
  const filters: { label: string; changes: FilterChanges }[] = [
    { label: examField.valueLabel, changes: { examId: "" } },
    { label: subjectField.valueLabel, changes: { subjectId: "" } },
    { label: search.free ? "Free only" : "", changes: { free: "" } },
  ];
  const active = filters.filter(({ label }) => label);

  const current = settled?.key === key ? settled : null;
  const total = current?.kind === "loaded" ? current.page.totalElements : null;

  function heading(): string {
    if (!current) return "Loading mock exams…";
    if (total === null) return "Mock exams";
    if (total === 0) return "No mock exams found";
    return `${total} ${search.free ? "free " : ""}${total === 1 ? "mock exam" : "mock exams"}`;
  }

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
      return active.length > 0 ? (
        <EmptyState
          icon={Search}
          title="No mock exams match these filters"
          description="Try removing one."
          action={
            <div className="-mb-2 -mr-2 flex flex-wrap justify-center">
              {active.map(({ label, changes }) => (
                <Button
                  key={label}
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
          }
        />
      ) : (
        <EmptyState icon={Search} title="No mock exams yet" description="Please check back soon." />
      );
    }
    if (page.content.length === 0) {
      return (
        <EmptyState
          icon={Search}
          title="There are no mock exams on this page"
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
          {page.content.map((mock) => (
            <li key={mock.id} className="min-w-0">
              <Link
                to={learner ? learnerMockPath(mock.id) : `/mock-exams/${mock.id}`}
                className="block h-full"
              >
                <Card className="flex h-full items-start hover:border-brand-300">
                  <ExamLogo
                    examId={mock.examId}
                    logoFileId={mock.examLogoFileId}
                    className="mr-4"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="min-w-0 break-words font-display text-lg font-medium text-slate-900">
                        {mock.title}
                      </h3>
                      {mock.free && <Badge variant="success">Free</Badge>}
                    </div>
                    <p className="break-words text-sm text-slate-700">
                      {mock.examName} · {mock.subjectName}
                    </p>
                    <p className="text-sm text-slate-500">
                      {mock.questionCount} {mock.questionCount === 1 ? "question" : "questions"} ·{" "}
                      {mock.durationMinutes} {mock.durationMinutes === 1 ? "minute" : "minutes"}
                    </p>
                  </div>
                </Card>
              </Link>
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
      <PublicHeader />

      <div
        className="bg-brand-50 px-4 pb-20 pt-6 md:px-6 md:pb-28 md:pt-12"
        style={{
          backgroundImage:
            "repeating-linear-gradient(to bottom, transparent 0, transparent 39px, var(--color-brand-100) 39px, var(--color-brand-100) 40px)",
        }}
      >
        <div className="mx-auto max-w-7xl">
          <h1 className="font-display text-3xl font-medium text-slate-900 md:leading-10">
            Practise with mock exams
          </h1>
          <p className="mt-0.5 text-sm text-slate-700 md:mt-0 md:leading-10">
            Take a timed mock exam and see which topics to work on. Free ones need no account.
          </p>
        </div>
      </div>

      <main className="px-4 pb-16 md:px-6">
        <div className="mx-auto max-w-7xl">
          <div
            role="search"
            aria-label="Filter mock exams"
            className="relative z-10 -mt-12 grid items-end gap-4 rounded-card border border-slate-200 bg-white p-4 shadow-sm md:-mt-16 md:grid-cols-3 md:p-6"
          >
            <FilterCombobox field={examField} onChange={change} />
            <FilterCombobox field={subjectField} onChange={change} />
            <div className="justify-self-start">
              <Switch
                label="Free only"
                checked={Boolean(search.free)}
                onChange={(checked) => change({ free: checked ? "true" : "" })}
              />
            </div>
          </div>

          {examsFailed && (
            <div className="mt-4">
              <ErrorState
                message="We couldn't load the exams and subjects."
                onRetry={() => {
                  setExamsFailed(false);
                  setExamsReloadKey((count) => count + 1);
                }}
              />
            </div>
          )}

          <section aria-label="Mock exams">
            <div className="mb-3 mt-6 flex items-center justify-between md:mb-4 md:mt-8 md:min-h-[40px]">
              <h2
                aria-live="polite"
                className="min-w-0 break-words font-display text-lg font-medium text-slate-900"
              >
                {heading()}
              </h2>
              {active.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setSearchParams({})}
                  className="ml-3 h-10 shrink-0"
                >
                  Clear filters
                </Button>
              )}
            </div>
            {total === 0 ? <div className="rounded-card bg-white">{results()}</div> : results()}
          </section>

          {signedOut && (
            <p className="mt-12 text-center text-sm text-slate-500">
              Want to keep your results and see the answers?{" "}
              <Link
                to="/mock-exams/signup"
                className="font-medium text-brand-500 hover:text-brand-600"
              >
                Create an account
              </Link>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
