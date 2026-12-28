import { X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import type { CreatorProfile } from "@/api/creators";
import {
  getMyTeaching,
  getTutorFilters,
  LEARNER_LEVELS,
  type LearnerLevel,
  MAX_AREA_LENGTH,
  MAX_EXAMS,
  MAX_PENDING_SUGGESTIONS,
  MAX_SUBJECTS,
  type TeachingDetails,
  type TeachingHours,
  type TeachingItemRef,
  updateMyTeaching,
} from "@/api/teaching";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { AvailabilityEditor } from "@/features/creators/components/AvailabilityEditor";
import { TeachingItemPicker } from "@/features/creators/components/TeachingItemPicker";
import {
  type HoursDraft,
  hoursProblem,
  toHoursDraft,
  toTeachingHours,
} from "@/features/creators/teachingHours";
import { type ItemDraft, sameItem } from "@/features/creators/teachingItems";
import { COUNTRIES } from "@/utils/countries";

interface SubjectDraft {
  item: ItemDraft;
  levels: LearnerLevel[];
}

interface ExamDraft {
  item: ItemDraft;
  subjects: ItemDraft[];
}

interface Draft {
  directoryListed: boolean;
  inPerson: boolean;
  country: string;
  region: string;
  city: string;
  subjects: SubjectDraft[];
  exams: ExamDraft[];
  hours: HoursDraft[];
}

interface Choices {
  subjects: ItemDraft[];
  exams: ItemDraft[];
  /** The subjects each exam is limited to, by exam id; empty means any. */
  examSubjectIds: Record<string, string[]>;
  /** The subjects an exam starts with when it is added, by exam id. */
  compulsorySubjectIds: Record<string, string[]>;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "loaded"; draft: Draft; choices: Choices }
  | { kind: "error"; message: string };

function toDraft(details: TeachingDetails): Draft {
  return {
    directoryListed: details.directoryListed,
    inPerson: details.inPerson,
    country: details.country ?? "",
    region: details.region ?? "",
    city: details.city ?? "",
    subjects: details.subjects.map(({ subject, levels }) => ({ item: subject, levels })),
    exams: details.exams.map(({ exam, subjects }) => ({ item: exam, subjects })),
    hours: details.availability.map(toHoursDraft),
  };
}

function toRef(item: ItemDraft): TeachingItemRef {
  return item.id !== null ? { id: item.id } : { name: item.name };
}

/** Every distinct item of a list, with the listed ones first. */
function distinct(items: ItemDraft[]): ItemDraft[] {
  return items.filter((item, index) => items.findIndex((other) => sameItem(item, other)) === index);
}

function pendingOf(items: ItemDraft[]): ItemDraft[] {
  return distinct(items.filter((item) => item.status === "PENDING"));
}

function subjectItems(draft: Draft): ItemDraft[] {
  return [
    ...draft.subjects.map((subject) => subject.item),
    ...draft.exams.flatMap((exam) => exam.subjects),
  ];
}

/** The first thing to fix before saving, or null. The server stays the authority. */
function problemWith(draft: Draft): string | null {
  const noLevel = draft.subjects.find((subject) => subject.levels.length === 0);
  if (noLevel) return `Choose at least one level for ${noLevel.item.name}.`;
  const pending =
    pendingOf(subjectItems(draft)).length + pendingOf(draft.exams.map((exam) => exam.item)).length;
  if (pending > MAX_PENDING_SUGGESTIONS) {
    return `You can have at most ${MAX_PENDING_SUGGESTIONS} suggestions waiting for approval.`;
  }
  const hours = hoursProblem(draft.hours);
  if (hours) return hours;
  if (draft.inPerson && (!draft.country || !draft.city.trim())) {
    return "Add the country and city where you teach in person.";
  }
  return null;
}

function listingHint(listed: boolean, published: boolean, approved: boolean): string {
  if (published && approved) {
    return "Anyone looking for a tutor can find you by subject, exam, time and place.";
  }
  const missing = [
    !published && "publish your public page",
    !approved && "add at least one approved subject or exam",
  ]
    .filter(Boolean)
    .join(" and ");
  return listed
    ? `You won't appear there until you ${missing}.`
    : `To turn this on, first ${missing}.`;
}

function StatusBadge({ item }: { item: ItemDraft }) {
  if (item.status === "PENDING") return <Badge variant="warning">Pending</Badge>;
  if (item.status === "RETIRED") return <Badge>No longer offered</Badge>;
  return null;
}

/** What the tutor teaches, their one-on-one hours, where they teach and whether they're listed. */
export function TeachingCard({ profile }: { profile: CreatorProfile }) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getMyTeaching(), getTutorFilters()])
      .then(([details, filters]) => {
        if (cancelled) return;
        const active = ({ id, name }: { id: string; name: string }): ItemDraft => ({
          id,
          name,
          status: "ACTIVE",
        });
        setState({
          kind: "loaded",
          draft: toDraft(details),
          choices: {
            subjects: filters.subjects.map(active),
            exams: filters.exams.map(active),
            examSubjectIds: Object.fromEntries(
              filters.exams.map((exam) => [exam.id, exam.subjectIds]),
            ),
            compulsorySubjectIds: Object.fromEntries(
              filters.exams.map((exam) => [exam.id, exam.compulsorySubjectIds]),
            ),
          },
        });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load your teaching details."),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function patch(change: Partial<Draft>) {
    setSaved(false);
    setState((current) =>
      current.kind === "loaded" ? { ...current, draft: { ...current.draft, ...change } } : current,
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== "loaded") return;
    const { draft } = state;
    setSaved(false);
    const problem = problemWith(draft);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const updated = await updateMyTeaching({
        directoryListed: draft.directoryListed,
        inPerson: draft.inPerson,
        country: draft.inPerson ? draft.country : null,
        region: draft.inPerson ? draft.region.trim() || null : null,
        city: draft.inPerson ? draft.city.trim() : null,
        subjects: draft.subjects.map(({ item, levels }) => ({ subject: toRef(item), levels })),
        exams: draft.exams.map(({ item, subjects }) => ({
          exam: toRef(item),
          subjects: subjects.map(toRef),
        })),
        availability: draft.hours
          .map(toTeachingHours)
          .filter((hours): hours is TeachingHours => hours !== null),
      });
      setState({ ...state, draft: toDraft(updated) });
      setSaved(true);
    } catch (caught) {
      setError(getErrorMessage(caught, "Failed to save your teaching details."));
    } finally {
      setSaving(false);
    }
  }

  function renderForm({ draft, choices }: { draft: Draft; choices: Choices }) {
    const { subjects, exams } = draft;
    // The tutor's own suggestions can be reused before they're approved, e.g. for an exam.
    const subjectOptions = distinct([...choices.subjects, ...pendingOf(subjectItems(draft))]);
    const published = profile.publicProfileEnabled && profile.publicHandle !== null;
    const approved = [...subjects, ...exams].some(({ item }) => item.status === "ACTIVE");

    function updateSubject(index: number, levels: LearnerLevel[]) {
      patch({ subjects: subjects.map((entry, i) => (i === index ? { ...entry, levels } : entry)) });
    }

    function updateExam(index: number, next: ItemDraft[]) {
      patch({
        exams: exams.map((entry, i) => (i === index ? { ...entry, subjects: next } : entry)),
      });
    }

    function addExam(item: ItemDraft) {
      const compulsory = (item.id !== null && choices.compulsorySubjectIds[item.id]) || [];
      const initial = choices.subjects
        .filter(({ id }) => id !== null && compulsory.includes(id))
        .slice(0, MAX_SUBJECTS);
      patch({ exams: [...exams, { item, subjects: initial }] });
    }

    return (
      <form onSubmit={handleSubmit}>
        <fieldset disabled={saving} className="min-w-0 space-y-6">
          <section className="space-y-3">
            <h3 className="text-sm font-medium text-slate-900">Subjects</h3>
            {subjects.map(({ item, levels }, index) => (
              <div
                key={item.id ?? item.name}
                role="group"
                aria-label={item.name}
                className="space-y-3 rounded-lg border border-slate-200 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="break-words text-sm font-medium text-slate-900">
                      {item.name}
                    </span>
                    <StatusBadge item={item} />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => patch({ subjects: subjects.filter((_, i) => i !== index) })}
                  >
                    Remove
                  </Button>
                </div>
                <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  {LEARNER_LEVELS.map((level) => (
                    <label
                      key={level.value}
                      className="flex items-center gap-2 text-sm text-slate-700 mobile:min-h-11"
                    >
                      <Checkbox
                        checked={levels.includes(level.value)}
                        onChange={(event) =>
                          updateSubject(
                            index,
                            event.target.checked
                              ? [...levels, level.value]
                              : levels.filter((value) => value !== level.value),
                          )
                        }
                      />
                      <span>
                        {level.label} <span className="text-xs text-slate-500">({level.ages})</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {subjects.length < MAX_SUBJECTS && (
              <TeachingItemPicker
                id="teaching-subject"
                label="Add a subject"
                noun="subject"
                options={subjectOptions}
                chosen={subjects.map((subject) => subject.item)}
                onAdd={(item) => patch({ subjects: [...subjects, { item, levels: [] }] })}
              />
            )}
          </section>

          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-medium text-slate-900">Exam preparation</h3>
              <p className="text-xs text-slate-500">
                Add the subjects you prepare students in, or none for an exam such as IELTS.
              </p>
            </div>
            {exams.map(({ item, subjects: examSubjects }, index) => {
              const covered = (item.id !== null && choices.examSubjectIds[item.id]) || [];
              return (
                <div
                  key={item.id ?? item.name}
                  role="group"
                  aria-label={item.name}
                  className="space-y-3 rounded-lg border border-slate-200 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="break-words text-sm font-medium text-slate-900">
                        {item.name}
                      </span>
                      <StatusBadge item={item} />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => patch({ exams: exams.filter((_, i) => i !== index) })}
                    >
                      Remove
                    </Button>
                  </div>
                  {examSubjects.length > 0 && (
                    <ul className="flex flex-wrap gap-2">
                      {examSubjects.map((subject) => (
                        <li
                          key={subject.id ?? subject.name}
                          className="flex items-center gap-1.5 rounded-full bg-slate-100 pl-3 text-sm text-slate-700"
                        >
                          {subject.name}
                          <StatusBadge item={subject} />
                          <button
                            type="button"
                            aria-label={`Remove ${subject.name} from ${item.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 mobile:h-11 mobile:w-11"
                            onClick={() =>
                              updateExam(
                                index,
                                examSubjects.filter((other) => other !== subject),
                              )
                            }
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {examSubjects.length < MAX_SUBJECTS && (
                    <TeachingItemPicker
                      id={`teaching-exam-${index}-subject`}
                      label={`Add a subject for ${item.name}`}
                      noun="subject"
                      options={
                        covered.length === 0
                          ? subjectOptions
                          : choices.subjects.filter(({ id }) => id !== null && covered.includes(id))
                      }
                      allowSuggest={covered.length === 0}
                      chosen={examSubjects}
                      onAdd={(subject) => updateExam(index, [...examSubjects, subject])}
                    />
                  )}
                </div>
              );
            })}
            {exams.length < MAX_EXAMS && (
              <TeachingItemPicker
                id="teaching-exam"
                label="Add an exam"
                noun="exam"
                options={choices.exams}
                chosen={exams.map((exam) => exam.item)}
                onAdd={addExam}
              />
            )}
          </section>

          <section>
            <h3 className="text-sm font-medium text-slate-900">One-on-one hours</h3>
            <p className="text-xs text-slate-500">
              When you're usually available each week, in your timezone ({profile.timezone}). For
              hours that run to midnight, end at 00:00.
            </p>
            <AvailabilityEditor hours={draft.hours} onChange={(hours) => patch({ hours })} />
          </section>

          <section className="space-y-3">
            <Switch
              label="I teach in person"
              hint="Your country, state and city are shown publicly. Your contact address never is."
              checked={draft.inPerson}
              onChange={(inPerson) => patch({ inPerson })}
            />
            {draft.inPerson && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Country" htmlFor="teaching-country" className="sm:col-span-2">
                  <Select
                    id="teaching-country"
                    value={draft.country}
                    onChange={(event) => patch({ country: event.target.value })}
                  >
                    <option value="">Choose a country…</option>
                    {COUNTRIES.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="State or region (optional)" htmlFor="teaching-region">
                  <Input
                    id="teaching-region"
                    maxLength={MAX_AREA_LENGTH}
                    value={draft.region}
                    onChange={(event) => patch({ region: event.target.value })}
                  />
                </FormField>
                <FormField label="City" htmlFor="teaching-city">
                  <Input
                    id="teaching-city"
                    maxLength={MAX_AREA_LENGTH}
                    value={draft.city}
                    onChange={(event) => patch({ city: event.target.value })}
                  />
                </FormField>
              </div>
            )}
          </section>

          <Switch
            label="List me on the tutors page"
            hint={listingHint(draft.directoryListed, published, approved)}
            checked={draft.directoryListed}
            disabled={!draft.directoryListed && !(published && approved)}
            onChange={(directoryListed) => patch({ directoryListed })}
          />

          {error && <Alert variant="error">{error}</Alert>}
          {saved && <Alert variant="success">Teaching details updated.</Alert>}
          <Button type="submit" loading={saving}>
            {saving ? "Saving…" : "Save teaching details"}
          </Button>
        </fieldset>
      </form>
    );
  }

  return (
    <Card>
      <div className="space-y-4">
        <div>
          <h2 className="font-display text-base font-medium text-slate-900">What you teach</h2>
          <p className="text-sm text-slate-500">
            Your subjects, exams, hours and teaching area show on your public page, and help people
            find you if you list yourself on the tutors page.
          </p>
        </div>
        {state.kind === "loading" && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Loading teaching details…
          </div>
        )}
        {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
        {state.kind === "loaded" && renderForm(state)}
      </div>
    </Card>
  );
}
