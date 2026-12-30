import { ChevronDown } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  type CatalogItem,
  type ExamSubjectInput,
  getTutorFilters,
  setExamSubjects,
} from "@/api/teaching";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";

interface ExamSubjectsModalProps {
  exam: CatalogItem;
  onSaved: () => void;
  onClose: () => void;
}

/** Chooses the subjects an exam covers, the only ones tutors can then add to it, and which are optional. */
export function ExamSubjectsModal({ exam, onSaved, onClose }: ExamSubjectsModalProps) {
  const [active, setActive] = useState<{ id: string; name: string }[] | null>(null);
  const [chosen, setChosen] = useState<ExamSubjectInput[]>(() =>
    exam.subjects.map(({ id, optional }) => ({ id, optional })),
  );
  const [query, setQuery] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTutorFilters()
      .then((filters) => {
        if (!cancelled) setActive(filters.subjects);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(getErrorMessage(caught, "Failed to load the subjects."));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Subjects retired since they were added stay on the exam until unticked.
  const retired = exam.subjects.filter((subject) => subject.status === "RETIRED");
  const search = query.trim().toLowerCase();
  // Unticking the last one shows every subject again.
  const showingSelected = selectedOnly && chosen.length > 0;
  const matches = (subject: { id: string; name: string }) =>
    subject.name.toLowerCase().includes(search) &&
    (!showingSelected || chosen.some(({ id }) => id === subject.id));
  const shownActive = (active ?? []).filter(matches);
  const shownRetired = retired.filter(matches);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await setExamSubjects(exam.id, chosen);
      onSaved();
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the subjects."));
      setSaving(false);
    }
  }

  function option(subject: { id: string; name: string }, isRetired: boolean) {
    const entry = chosen.find(({ id }) => id === subject.id);
    return (
      <div key={subject.id} className="flex items-center justify-between gap-3 text-sm">
        <label className="flex min-w-0 items-center gap-2 text-slate-700 mobile:min-h-11">
          <Checkbox
            checked={entry !== undefined}
            onChange={(event) =>
              setChosen(
                event.target.checked
                  ? [...chosen, { id: subject.id, optional: false }]
                  : chosen.filter(({ id }) => id !== subject.id),
              )
            }
          />
          <span className="min-w-0 break-words">{subject.name}</span>
          {isRetired && <Badge>Retired</Badge>}
        </label>
        {entry && (
          <label className="flex shrink-0 items-center gap-2 text-slate-500 mobile:min-h-11">
            <Checkbox
              aria-label={`${subject.name} is optional`}
              checked={entry.optional}
              onChange={(event) =>
                setChosen(
                  chosen.map((other) =>
                    other === entry ? { ...entry, optional: event.target.checked } : other,
                  ),
                )
              }
            />
            Optional
          </label>
        )}
      </div>
    );
  }

  return (
    <Modal open onClose={onClose} title={`Subjects for ${exam.name}`}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-700">
          Tutors can add only the subjects you tick to this exam. Tick none to let them choose any
          subject. Compulsory subjects are added for tutors when they choose this exam; they can
          remove any they don't teach. Subjects tutors have already added stay on their profiles.
        </p>
        {active === null && !error && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Loading subjects…
          </div>
        )}
        {active !== null && (
          <fieldset disabled={saving} className="min-w-0">
            <legend className="mb-2 text-sm font-medium text-slate-900">
              {chosen.length === 0 ? (
                "Any subject"
              ) : (
                <button
                  type="button"
                  aria-expanded={showingSelected}
                  onClick={() => setSelectedOnly(!showingSelected)}
                  className="inline-flex items-center gap-1 rounded text-brand-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 mobile:min-h-11"
                >
                  {chosen.length} selected
                  <ChevronDown
                    className={showingSelected ? "h-4 w-4 rotate-180" : "h-4 w-4"}
                    aria-hidden
                  />
                </button>
              )}
            </legend>
            <Input
              type="search"
              aria-label="Search subjects"
              placeholder="Search subjects"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="mb-2"
              onKeyDown={(event) => {
                // Enter would save the whole form mid-search.
                if (event.key === "Enter") event.preventDefault();
              }}
            />
            <div className="max-h-80 space-y-2 overflow-y-auto rounded-panel border border-slate-200 p-3">
              {shownActive.map((subject) => option(subject, false))}
              {shownRetired.map((subject) => option(subject, true))}
              {search && shownActive.length + shownRetired.length === 0 && (
                <p className="text-sm text-slate-500">No matching subjects.</p>
              )}
            </div>
          </fieldset>
        )}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={active === null}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
