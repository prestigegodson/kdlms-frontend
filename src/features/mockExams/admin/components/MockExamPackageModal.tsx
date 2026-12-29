import { type FormEvent, useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  createMockExamPackage,
  editMockExamPackage,
  listExams,
  MAX_PACKAGE_DESCRIPTION,
  MAX_PACKAGE_NAME,
  type MockExamPackage,
} from "@/api/mockExams";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { PriceFieldset } from "@/features/packages/components/PriceFieldset";
import { blankPrices, type CyclePrices, pricesIn } from "@/features/packages/priceInputs";
import { fromMinor } from "@/utils/currency";

const CYCLES = [
  { cycle: "MONTHLY", legend: "Monthly price", sold: "monthly" },
  { cycle: "ANNUAL", legend: "Yearly price", sold: "yearly" },
] as const;

function initialPrices(initial?: MockExamPackage): CyclePrices {
  const inputs: CyclePrices = { MONTHLY: blankPrices(), ANNUAL: blankPrices() };
  for (const { billingCycle, currency, amountMinor } of initial?.prices ?? []) {
    inputs[billingCycle][currency] = String(fromMinor(amountMinor));
  }
  return inputs;
}

interface MockExamPackageModalProps {
  initial?: MockExamPackage;
  onClose: () => void;
  onSaved: () => void;
}

/** Creates or edits a package. Its own retired exams stay listed, so saving doesn't drop them. */
export function MockExamPackageModal({ initial, onClose, onSaved }: MockExamPackageModalProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [examIds, setExamIds] = useState(() => initial?.exams.map(({ id }) => id) ?? []);
  const [prices, setPrices] = useState(() => initialPrices(initial));
  const [exams, setExams] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listExams()
      .then((active) => {
        if (cancelled) return;
        const retired = (initial?.exams ?? []).filter(
          ({ id }) => !active.some((exam) => exam.id === id),
        );
        setExams([
          ...active,
          ...retired.map((exam) => ({ ...exam, name: `${exam.name} (retired)` })),
        ]);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(getErrorMessage(caught, "Failed to load the exams"));
      });
    return () => {
      cancelled = true;
    };
  }, [initial]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priced = CYCLES.flatMap(({ cycle }) => pricesIn(prices[cycle], cycle));
    if (examIds.length === 0) {
      setError("Choose at least one exam.");
      return;
    }
    if (priced.length === 0) {
      setError("Enter at least one price.");
      return;
    }
    if (priced.some(({ amountMinor }) => amountMinor < 1)) {
      setError(
        "A price must be more than zero. Leave it blank if the package isn't sold that way.",
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input = { name, description, examIds, prices: priced };
      await (initial ? editMockExamPackage(initial.id, input) : createMockExamPackage(input));
      onSaved();
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the package."));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={initial ? `Edit ${initial.name}` : "Add package"}>
      <form className="space-y-4" onSubmit={(event) => void save(event)}>
        <FormField label="Name" htmlFor="mock-package-name">
          <Input
            id="mock-package-name"
            required
            minLength={2}
            maxLength={MAX_PACKAGE_NAME}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        <FormField label="Description (optional)" htmlFor="mock-package-description">
          <Textarea
            id="mock-package-description"
            rows={2}
            maxLength={MAX_PACKAGE_DESCRIPTION}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </FormField>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Exams</legend>
          <p className="text-xs text-slate-500">
            {initial
              ? "Exams you add reach current subscribers at once. An exam can't be removed while anyone is subscribed."
              : "A subscriber can take every mock exam of the exams you choose."}
          </p>
          {exams === null && !error && <Skeleton className="h-16 w-full" />}
          <div className="grid gap-3 sm:grid-cols-2">
            {exams?.map((exam) => (
              <label key={exam.id} className="flex items-center gap-2 text-sm text-slate-700">
                <Checkbox
                  checked={examIds.includes(exam.id)}
                  onChange={(event) =>
                    setExamIds((current) =>
                      event.target.checked
                        ? [...current, exam.id]
                        : current.filter((id) => id !== exam.id),
                    )
                  }
                />
                {exam.name}
              </label>
            ))}
          </div>
        </fieldset>
        {CYCLES.map(({ cycle, legend, sold }) => (
          <PriceFieldset
            key={cycle}
            idPrefix={`mock-package-price-${cycle.toLowerCase()}`}
            legend={legend}
            help={`Leave a currency blank to not sell the package ${sold} in it.`}
            values={prices[cycle]}
            onChange={(currency, value) =>
              setPrices((current) => ({
                ...current,
                [cycle]: { ...current[cycle], [currency]: value },
              }))
            }
          />
        ))}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || exams === null}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
