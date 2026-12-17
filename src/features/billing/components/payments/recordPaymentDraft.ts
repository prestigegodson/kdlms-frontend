import type { BillView, OutstandingTermView } from "@/api/billing";
import type { Settlement } from "@/api/feePayments";
import type { StaffPaymentRequest, TermStatusView } from "@/api/staffFeePayments";
import {
  parseAmount,
  toMinorUnits,
} from "@/features/billing/components/paymentForm/paymentAmounts";
import {
  type ChildDrafts,
  childRequests,
  type PaymentChildOption,
  prefillAmount,
  selectedOptions,
  totalMinor,
} from "@/features/billing/components/paymentForm/paymentChildren";
import type { PaymentDetails } from "@/features/billing/components/paymentForm/paymentDetails";
import { suggestSettlement } from "@/features/billing/components/payments/reviewDraft";

/**
 * The admin's Record payment form (Phase 45I, D12) - the same children/amounts/optional-fees
 * drafts as the guardian sheet, plus a per-child settlement for "Record & confirm".
 */

/**
 * A searched-and-added student as a children-step row - one more row per earlier term they owe for,
 * so staff can change how the payment is split. Carries what the settlement suggestion needs.
 */
export interface RecordChildOption extends PaymentChildOption {
  studentName: string;
  /** Set on an earlier term's row; null on the row for the payment's own term. */
  earlierTermId: string | null;
  admissionNumber: string;
  billedMinor: number | null;
  confirmedPaidMinor: number;
}

/**
 * The row for the payment's own term: their live term status (from the ledger) and their bill's
 * unselected optional fees (none when they have no bill). Unlike a guardian, an admin may record
 * against a paid-in-full term (D6) - it's flagged, never disabled. With earlier terms owed, the name
 * carries the term so each row reads on its own.
 */
export function recordChildOption(
  student: { id: string; name: string; admissionNumber: string },
  status: TermStatusView,
  bill: BillView | null,
  termLabel: string,
): RecordChildOption {
  let outstandingMinor: number | null = null;
  if (status.state === "PAID_IN_FULL") {
    outstandingMinor = 0;
  } else if (status.balance !== null) {
    outstandingMinor = Math.max(
      toMinorUnits(status.balance) - toMinorUnits(status.pendingAmount),
      0,
    );
  }
  return {
    rowId: student.id,
    studentId: student.id,
    studentName: student.name,
    earlierTermId: null,
    name: bill?.outstanding?.length ? `${student.name} - ${termLabel}` : student.name,
    admissionNumber: student.admissionNumber,
    groupLabel: "",
    disabledReason: null,
    warning:
      status.state === "PAID_IN_FULL"
        ? "Already paid in full for this term - this is recorded as an extra payment"
        : null,
    balance: status.balance,
    outstandingMinor,
    optionalFees: (bill?.optionalLines ?? [])
      .filter((line): line is typeof line & { feeId: string } => line.feeId !== null)
      .map((line) => ({ feeId: line.feeId, feeName: line.feeName, amount: line.amount })),
    billedMinor: status.billed === null ? null : toMinorUnits(status.billed),
    confirmedPaidMinor: toMinorUnits(status.confirmedPaid),
  };
}

/** The rows for the earlier terms a student still owes for, oldest first. */
export function earlierTermOptions(
  student: { id: string; name: string; admissionNumber: string },
  outstanding: OutstandingTermView[],
): RecordChildOption[] {
  return outstanding.map((owed) => ({
    rowId: `${student.id}:${owed.termId}`,
    studentId: student.id,
    studentName: student.name,
    earlierTermId: owed.termId,
    name: `${student.name} - ${owed.termName}, ${owed.sessionName}`,
    admissionNumber: student.admissionNumber,
    groupLabel: "",
    disabledReason: null,
    balance: owed.amount,
    outstandingMinor: Math.max(toMinorUnits(owed.amount) - toMinorUnits(owed.pending), 0),
    optionalFees: [],
    // `amount` is what's left after confirmed payments, so paying it off settles the term.
    billedMinor: toMinorUnits(owed.amount),
    confirmedPaidMinor: 0,
  }));
}

/** An added student's starting drafts: everything owed, leaving out a term with nothing left when another has some. */
export function recordDrafts(rows: RecordChildOption[]): ChildDrafts {
  const owes = rows.some((row) => prefillAmount(row) !== "");
  return Object.fromEntries(
    rows.map((row) => {
      const amountText = prefillAmount(row);
      return [row.rowId, { selected: amountText !== "" || !owes, amountText, optionalFeeIds: [] }];
    }),
  );
}

/** What confirming this child's draft now would settle as - its ticked optional fees join the bill (D8). */
export function recordSuggestion(option: RecordChildOption, drafts: ChildDrafts): Settlement {
  const draft = drafts[option.rowId];
  const ticked = new Set(draft?.optionalFeeIds ?? []);
  const added = option.optionalFees
    .filter((fee) => ticked.has(fee.feeId))
    .reduce((sum, fee) => sum + toMinorUnits(fee.amount), 0);
  const billMinor = option.billedMinor === null ? null : option.billedMinor + added;
  return suggestSettlement(
    billMinor,
    option.confirmedPaidMinor + (parseAmount(draft?.amountText ?? "") ?? 0),
  );
}

/**
 * `other` set: an "other" payment (D24) - no term (the backend tags it with the current one), no
 * optional fees, and no settlement (always confirmed in full).
 */
export function buildStaffRequest(
  termId: string,
  options: RecordChildOption[],
  drafts: ChildDrafts,
  details: PaymentDetails,
  confirmNow: boolean,
  settlements: Record<string, Settlement>,
  other: { otherItemId: string | null; purposeLabel: string | null } | null = null,
): StaffPaymentRequest {
  const selected = selectedOptions(options, drafts);
  if (other) {
    return {
      termId: null,
      purpose: "OTHER",
      ...other,
      payerName: details.payerName.trim(),
      paymentDate: details.paymentDate,
      method: details.method ?? "OTHER",
      note: details.note.trim() === "" ? null : details.note.trim(),
      totalAmount: totalMinor(options, drafts) / 100,
      confirmNow,
      children: childRequests(options, drafts).map((child) => ({
        ...child,
        optionalFeeIds: [],
        settlement: null,
      })),
    };
  }
  return {
    termId,
    payerName: details.payerName.trim(),
    paymentDate: details.paymentDate,
    method: details.method ?? "OTHER",
    note: details.note.trim() === "" ? null : details.note.trim(),
    totalAmount: totalMinor(options, drafts) / 100,
    confirmNow,
    // One request per ticked row, in the same order.
    children: childRequests(options, drafts).map((child, index) => {
      const option = selected[index];
      return {
        ...child,
        ...(option.earlierTermId ? { termId: option.earlierTermId } : {}),
        settlement: confirmNow
          ? (settlements[option.rowId] ?? recordSuggestion(option, drafts))
          : null,
      };
    }),
  };
}
