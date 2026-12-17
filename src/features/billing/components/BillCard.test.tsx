import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BillView } from "@/api/billing";
import { BillCard } from "@/features/billing/components/BillCard";

const BASE: BillView = {
  studentId: "student-1",
  studentName: "Ada Obi",
  admissionNumber: "SCH/2026/0001",
  classId: "class-1",
  className: "Primary 1A",
  levelId: "level-1",
  levelName: "Primary",
  sessionId: "session-1",
  sessionName: "2026/2027",
  termId: "term-1",
  termName: "First Term",
  termNumber: 1,
  billReference: "SCH/2026/0001-T1",
  billable: true,
  chargedLines: [{ feeId: "fee-1", feeName: "Tuition", amount: 5000 }],
  optionalLines: [],
  transportFares: [],
  total: 5000,
  currency: "NGN",
  bankAccounts: [],
  instructions: null,
  advance: false,
  creditApplied: 0,
  amountReceived: 0,
  settledShortfall: 0,
  outstanding: [],
  outstandingTotal: 0,
  unusedCredit: 0,
  totalDue: 0,
};

describe("BillCard", () => {
  it("renders the Optional group's lines when present", () => {
    const bill: BillView = {
      ...BASE,
      optionalLines: [{ feeId: "fee-2", feeName: "Excursion", amount: 2500 }],
    };

    render(<BillCard bill={bill} />);

    expect(screen.getByText("Optional — not included in the total")).toBeInTheDocument();
    expect(screen.getByText("Excursion")).toBeInTheDocument();
  });

  it("omits the Optional heading when there are no optional lines", () => {
    render(<BillCard bill={BASE} />);

    expect(screen.queryByText("Optional — not included in the total")).not.toBeInTheDocument();
  });

  it("renders the School bus fare table with route rows, dashing an unpriced direction", () => {
    const bill: BillView = {
      ...BASE,
      transportFares: [
        { routeName: "Ikeja", oneWayAmount: 25000, toAndFroAmount: 45000 },
        { routeName: "Lekki", oneWayAmount: 30000, toAndFroAmount: null },
      ],
    };

    render(<BillCard bill={bill} />);

    expect(screen.getByText("School bus fares")).toBeInTheDocument();
    expect(screen.getByText(/already included in the charges above/)).toBeInTheDocument();
    expect(screen.getByText("Ikeja")).toBeInTheDocument();
    expect(screen.getByText("Lekki")).toBeInTheDocument();
    const dashes = screen.getAllByText("—");
    expect(dashes.length).toBeGreaterThan(0);
  });

  it("omits the School bus heading when there are no fare rows", () => {
    render(<BillCard bill={BASE} />);

    expect(screen.queryByText("School bus fares")).not.toBeInTheDocument();
  });

  it("adds nothing after the total when nothing has been paid or is owed", () => {
    render(<BillCard bill={BASE} />);

    expect(screen.queryByText("Amount due")).not.toBeInTheDocument();
    expect(screen.queryByText("Total due")).not.toBeInTheDocument();
  });

  it("lists payments, each earlier term owed for and the total due", () => {
    render(
      <BillCard
        bill={{
          ...BASE,
          total: 100000,
          amountReceived: 30000,
          outstanding: [
            {
              termId: "term-0",
              termName: "Third Term",
              sessionName: "2025/2026",
              amount: 40000,
              pending: 0,
            },
          ],
          outstandingTotal: 40000,
          totalDue: 110000,
        }}
      />,
    );

    expect(screen.getByText("Less: payments received")).toBeInTheDocument();
    expect(screen.getByText("−₦30,000.00")).toBeInTheDocument();
    expect(screen.getByText("Outstanding – Third Term 2025/2026")).toBeInTheDocument();
    expect(screen.getByText("₦40,000.00")).toBeInTheDocument();
    expect(screen.getByText("Total due")).toBeInTheDocument();
    expect(screen.getByText("₦110,000.00")).toBeInTheDocument();
    expect(screen.queryByText(/unused credit/)).not.toBeInTheDocument();
  });

  it("calls the last row Amount due with no earlier debt, and mentions unused credit", () => {
    render(
      <BillCard bill={{ ...BASE, creditApplied: 1000, unusedCredit: 2500, totalDue: 4000 }} />,
    );

    expect(screen.getByText("Less: credit brought forward")).toBeInTheDocument();
    expect(screen.getByText("Amount due")).toBeInTheDocument();
    expect(screen.getByText(/₦2,500.00 of unused credit/)).toBeInTheDocument();
  });
});
