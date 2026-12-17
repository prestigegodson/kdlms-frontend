import { describe, expect, it } from "vitest";
import {
  childRequests,
  childrenStepValid,
  hasOptionalFees,
  type PaymentChildOption,
  splitAmount,
} from "@/features/billing/components/paymentForm/paymentChildren";

function option(overrides: Partial<PaymentChildOption> = {}): PaymentChildOption {
  return {
    rowId: "s1",
    studentId: "s1",
    name: "Ada Obi",
    groupLabel: "",
    disabledReason: null,
    balance: 100000,
    outstandingMinor: 150_000_00,
    optionalFees: [{ feeId: "fee-x", feeName: "Excursion", amount: 5000 }],
    owedEarlier: [
      { label: "First Term", minor: 40_000_00 },
      { label: "Second Term", minor: 10_000_00 },
    ],
    termLabel: "Third Term",
    ...overrides,
  };
}

function drafts(amountText: string) {
  return { s1: { selected: true, amountText, optionalFeeIds: ["fee-x"] } };
}

describe("splitAmount", () => {
  it("clears the oldest term before anything reaches the next", () => {
    expect(splitAmount(option(), 45_000_00)).toEqual([
      { label: "First Term", minor: 40_000_00 },
      { label: "Second Term", minor: 5_000_00 },
    ]);
  });

  it("puts the rest on the term being paid for, overpayment included", () => {
    expect(splitAmount(option(), 200_000_00)).toEqual([
      { label: "First Term", minor: 40_000_00 },
      { label: "Second Term", minor: 10_000_00 },
      { label: "Third Term", minor: 150_000_00 },
    ]);
  });

  it("is empty when nothing is owed from earlier terms", () => {
    expect(splitAmount(option({ owedEarlier: [] }), 100)).toEqual([]);
    // Every earlier term is already covered by a pending payment.
    expect(splitAmount(option({ owedEarlier: [{ label: "First Term", minor: 0 }] }), 100)).toEqual(
      [],
    );
  });
});

describe("optional fees with earlier terms owed", () => {
  it("offers them only once the amount goes past the earlier terms", () => {
    expect(hasOptionalFees([option()], drafts("50000"))).toBe(false);
    expect(childRequests([option()], drafts("50000"))[0].optionalFeeIds).toEqual([]);
    expect(hasOptionalFees([option()], drafts("55000"))).toBe(true);
    expect(childRequests([option()], drafts("55000"))[0].optionalFeeIds).toEqual(["fee-x"]);
  });
});

describe("childrenStepValid", () => {
  it("refuses more than the earlier terms owe once the term itself is settled", () => {
    const settled = option({ maxMinor: 50_000_00 });
    expect(childrenStepValid([settled], drafts("50000"))).toBe(true);
    expect(childrenStepValid([settled], drafts("50000.01"))).toBe(false);
  });
});
