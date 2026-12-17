import type { OptionalFeeView } from "@/api/feePayments";
import {
  formatAmountInput,
  fromMinorUnits,
  parseAmount,
  sumMinor,
} from "@/features/billing/components/paymentForm/paymentAmounts";

/**
 * The children-and-amounts half of a fee-payment form (D3), shared by the guardian's log-payment
 * sheet (Phase 45H) and the admin's Record payment modal (Phase 45I). Each side maps its own data
 * (a guardian's ward + term card; an admin's searched student + ledger) into a neutral
 * `PaymentChildOption`, so the step components and these helpers never know which one they serve.
 */

/** Mirrors backend FeePayment.MAX_CHILDREN. */
export const MAX_PAYMENT_CHILDREN = 10;

/** An earlier term a child still owes for, less what is already claimed and pending. */
export interface OwedTerm {
  label: string;
  minor: number;
}

export interface PaymentChildOption {
  /** Keys the row's draft - the student, or student and term where staff split a payment by hand. */
  rowId: string;
  studentId: string;
  name: string;
  /** Rows are grouped under this heading when more than one group is present (a guardian's schools). */
  groupLabel: string;
  /** Why the row can't be ticked, or null when it can. */
  disabledReason: string | null;
  /** A non-blocking caution shown in place of the balance hint (e.g. an admin recording against a paid-in-full term, D6). */
  warning?: string | null;
  /** The term's live balance (major units) - null with no bill (amount-only, D2); negative is a credit. */
  balance: number | null;
  /**
   * What's left to pay, in minor units, after confirmed and other pending payments, `owedEarlier`
   * included - the amount prefill and the overpayment-warning threshold. Null when there's no bill
   * and nothing owed.
   */
  outstandingMinor: number | null;
  /** The bill's unselected optional fees the payment may tick (D8). */
  optionalFees: OptionalFeeView[];
  /** Earlier terms the amount clears before it reaches the term being paid for, oldest first. */
  owedEarlier?: OwedTerm[];
  /** The term being paid for, as named in the split. */
  termLabel?: string;
  /** The most that may be paid, where the term itself is settled and only earlier ones are owed. */
  maxMinor?: number | null;
}

export interface ChildDraft {
  selected: boolean;
  amountText: string;
  optionalFeeIds: string[];
}

export type ChildDrafts = Record<string, ChildDraft>;

export function prefillAmount(option: PaymentChildOption): string {
  return option.outstandingMinor && option.outstandingMinor > 0
    ? formatAmountInput(fromMinorUnits(option.outstandingMinor))
    : "";
}

export function owedEarlierMinor(option: PaymentChildOption): number {
  return sumMinor((option.owedEarlier ?? []).map((term) => term.minor));
}

/**
 * Where an amount goes: earlier terms oldest first, then the term being paid for. Mirrors backend
 * OldestDebtFirst for display only - the backend does its own split. Empty when nothing is owed
 * from earlier terms, since the whole amount then goes to one term.
 */
export function splitAmount(option: PaymentChildOption, amountMinor: number): OwedTerm[] {
  if (owedEarlierMinor(option) === 0) {
    return [];
  }
  const shares: OwedTerm[] = [];
  let left = amountMinor;
  for (const term of option.owedEarlier ?? []) {
    const minor = Math.min(left, term.minor);
    if (minor > 0) {
      shares.push({ label: term.label, minor });
      left -= minor;
    }
  }
  if (left > 0) {
    shares.push({ label: option.termLabel ?? "this term", minor: left });
  }
  return shares;
}

/** The optional fees this draft can tick - none while its amount only covers earlier terms. */
export function offeredFees(
  option: PaymentChildOption,
  draft: ChildDraft | undefined,
): OptionalFeeView[] {
  const owed = owedEarlierMinor(option);
  return owed > 0 && (parseAmount(draft?.amountText ?? "") ?? 0) <= owed ? [] : option.optionalFees;
}

/** The row's amount, or null when it's blank, malformed or more than may be paid. */
export function validAmount(
  option: PaymentChildOption,
  draft: ChildDraft | undefined,
): number | null {
  const minor = parseAmount(draft?.amountText ?? "");
  return minor !== null && option.maxMinor != null && minor > option.maxMinor ? null : minor;
}

/** The ticked optional fees still tickable on this child's bill - a stale id is dropped silently. */
export function stillTickable(option: PaymentChildOption, feeIds: string[]): string[] {
  const available = new Set(option.optionalFees.map((fee) => fee.feeId));
  return feeIds.filter((feeId) => available.has(feeId));
}

/** Ticking a child prefills its outstanding balance if its amount is still blank. */
export function toggleChild(drafts: ChildDrafts, option: PaymentChildOption): ChildDrafts {
  const id = option.rowId;
  const current = drafts[id] ?? { selected: false, amountText: "", optionalFeeIds: [] };
  const selected = !current.selected;
  return {
    ...drafts,
    [id]: {
      ...current,
      selected,
      amountText:
        selected && current.amountText === "" ? prefillAmount(option) : current.amountText,
    },
  };
}

export function toggleOptionalFee(drafts: ChildDrafts, rowId: string, feeId: string): ChildDrafts {
  const draft = drafts[rowId];
  const ids = draft.optionalFeeIds.includes(feeId)
    ? draft.optionalFeeIds.filter((id) => id !== feeId)
    : [...draft.optionalFeeIds, feeId];
  return { ...drafts, [rowId]: { ...draft, optionalFeeIds: ids } };
}

export function selectedOptions<T extends PaymentChildOption>(
  options: T[],
  drafts: ChildDrafts,
): T[] {
  return options.filter(
    (option) => option.disabledReason === null && drafts[option.rowId]?.selected,
  );
}

/** How many children the ticked rows cover - a child may have a row per term. */
export function childCount(options: PaymentChildOption[]): number {
  return new Set(options.map((option) => option.studentId)).size;
}

export function childrenStepValid(options: PaymentChildOption[], drafts: ChildDrafts): boolean {
  const selected = selectedOptions(options, drafts);
  return (
    selected.length > 0 &&
    childCount(selected) <= MAX_PAYMENT_CHILDREN &&
    selected.every((option) => validAmount(option, drafts[option.rowId]) !== null)
  );
}

/** Total of every ticked child's valid amount, in minor units - an invalid amount counts as zero. */
export function totalMinor(options: PaymentChildOption[], drafts: ChildDrafts): number {
  return sumMinor(
    selectedOptions(options, drafts).map(
      (option) => parseAmount(drafts[option.rowId].amountText) ?? 0,
    ),
  );
}

/** Whether any ticked child has an unselected optional fee - the optional-fees step only appears then (D8). */
export function hasOptionalFees(options: PaymentChildOption[], drafts: ChildDrafts): boolean {
  return selectedOptions(options, drafts).some(
    (option) => offeredFees(option, drafts[option.rowId]).length > 0,
  );
}

/** Each ticked child's amount and still-tickable fees, for a submit/record body. */
export function childRequests(options: PaymentChildOption[], drafts: ChildDrafts) {
  return selectedOptions(options, drafts).map((option) => {
    const draft = drafts[option.rowId];
    const offered = { ...option, optionalFees: offeredFees(option, draft) };
    return {
      studentId: option.studentId,
      amount: fromMinorUnits(parseAmount(draft.amountText) ?? 0),
      optionalFeeIds: stillTickable(offered, draft.optionalFeeIds),
    };
  });
}
