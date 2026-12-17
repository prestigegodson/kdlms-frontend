import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as billingApi from "@/api/billing";
import type { BillSummaryView, BillView, BranchBillingSummaryView } from "@/api/billing";
import * as levelsApi from "@/api/levels";
import type { LevelView } from "@/api/levels";
import * as sessionsApi from "@/api/sessions";
import type { AcademicSessionView, TermView } from "@/api/sessions";
import * as paymentsApi from "@/api/staffFeePayments";
import { ledger } from "@/features/billing/components/payments/testFixtures";
import { BillsTab } from "@/features/billing/pages/BillsTab";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { resetBranchStore } from "@/stores/branchStore";
import { resetFeatureStore, useFeatureStore } from "@/stores/featureStore";

vi.mock("@/api/billing", async () => {
  const actual = await vi.importActual<typeof import("@/api/billing")>("@/api/billing");
  return {
    ...actual,
    listFees: vi.fn(),
    getBillingSummary: vi.fn(),
    getLevelBills: vi.fn(),
    getStudentBill: vi.fn(),
    getBillPublication: vi.fn(),
    getStudentBillAdjustments: vi.fn(),
    saveStudentBillAdjustments: vi.fn(),
  };
});

vi.mock("@/api/staffFeePayments", async () => {
  const actual =
    await vi.importActual<typeof import("@/api/staffFeePayments")>("@/api/staffFeePayments");
  return {
    ...actual,
    getStudentPaymentLedger: vi.fn(),
    voidAllocation: vi.fn(),
    getPendingPaymentCount: vi.fn(),
  };
});

vi.mock("@/api/levels", async () => {
  const actual = await vi.importActual<typeof import("@/api/levels")>("@/api/levels");
  return { ...actual, listLevels: vi.fn() };
});

vi.mock("@/api/sessions", async () => {
  const actual = await vi.importActual<typeof import("@/api/sessions")>("@/api/sessions");
  return { ...actual, listSessions: vi.fn(), listTerms: vi.fn() };
});

const SESSION: AcademicSessionView = {
  id: "session-1",
  schoolId: "school-1",
  name: "2026/2027",
  startDate: "2026-09-01",
  endDate: null,
  current: true,
};

const TERM: TermView = {
  id: "term-1",
  schoolId: "school-1",
  sessionId: "session-1",
  termNumber: 1,
  name: "First Term",
  startDate: "2026-09-01",
  endDate: "2026-12-01",
  current: true,
};

const LEVEL_1: LevelView = {
  id: "level-1",
  baseLevel: "PRIMARY",
  displayName: "Primary",
  rank: 1,
  status: "ACTIVE",
  subjectCount: 0,
  classCount: 2,
  subjectGroupCount: 0,
};

const SUMMARY: BranchBillingSummaryView = {
  branchId: "branch-1",
  branchName: "Main Campus",
  termId: "term-1",
  termName: "First Term",
  currency: "NGN",
  totalExpectedRevenue: 5000,
  byLevel: [
    { levelId: "level-1", levelName: "Primary", billableStudentCount: 1, expectedRevenue: 5000 },
  ],
};

const ROSTER: BillSummaryView[] = [
  {
    studentId: "student-1",
    studentName: "Ada Obi",
    admissionNumber: "SCH/2026/0001",
    className: "Primary 1A",
    billable: true,
    total: 5000,
    currency: "NGN",
    advance: false,
    confirmedPaid: 2000,
    pendingAmount: 500,
    balance: 3000,
    termPaymentStatus: "PART_PAID",
    hasPending: true,
    inCredit: false,
    creditApplied: 0,
    creditTransferred: 0,
    selectedOptionalFeeIds: [],
    outstandingTotal: 0,
    totalDue: 0,
  },
  {
    studentId: "student-2",
    studentName: "Bola Ade",
    admissionNumber: "SCH/2026/0002",
    className: "Primary 1B",
    billable: false,
    total: 0,
    currency: "NGN",
    advance: false,
    confirmedPaid: 0,
    pendingAmount: 0,
    balance: null,
    termPaymentStatus: "UNPAID",
    hasPending: false,
    inCredit: false,
    creditApplied: 0,
    creditTransferred: 0,
    selectedOptionalFeeIds: [],
    outstandingTotal: 0,
    totalDue: 0,
  },
];

const BILL: BillView = {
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

const ADJUSTMENTS: billingApi.StudentBillAdjustmentsView = {
  studentId: "student-1",
  studentName: "Ada Obi",
  admissionNumber: "SCH/2026/0001",
  classId: "class-1",
  className: "Primary 1A",
  levelId: "level-1",
  levelName: "Primary",
  termId: "term-1",
  termName: "First Term",
  termNumber: 1,
  sessionId: "session-1",
  sessionName: "2026/2027",
  currency: "NGN",
  billable: true,
  published: false,
  advance: false,
  fees: [
    {
      feeId: "fee-1",
      feeName: "Tuition",
      compulsory: true,
      applicableThisTerm: true,
      standardAmount: 5000,
      selected: false,
      overrideAmount: null,
      thisTermOnly: false,
      effectiveAmount: 5000,
    },
    {
      feeId: "fee-2",
      feeName: "Excursion",
      compulsory: false,
      applicableThisTerm: true,
      standardAmount: 2000,
      selected: false,
      overrideAmount: null,
      thisTermOnly: false,
      effectiveAmount: null,
    },
  ],
  extras: [],
  transport: {
    assignable: true,
    unassignableReason: null,
    routeId: null,
    direction: null,
    amount: null,
    routes: [],
  },
};

function signIn() {
  resetAuthStore();
  resetBranchStore();
  resetFeatureStore();
  useAuthStore.setState({
    user: {
      id: "user-1",
      email: "admin@school.example",
      firstName: "A",
      lastName: "B",
      role: "BRANCH_ADMIN",
      schoolId: "school-1",
      branchId: "branch-1",
    },
    accessToken: "access",
    refreshToken: "refresh",
  });
  useFeatureStore.setState({ billing: true, status: "loaded" });
}

describe("BillsTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signIn();
    vi.mocked(levelsApi.listLevels).mockResolvedValue([LEVEL_1]);
    vi.mocked(sessionsApi.listSessions).mockResolvedValue({
      content: [SESSION],
      totalElements: 1,
      totalPages: 1,
      number: 0,
      size: 50,
    });
    vi.mocked(sessionsApi.listTerms).mockResolvedValue([TERM]);
    vi.mocked(billingApi.listFees).mockResolvedValue([]);
    vi.mocked(billingApi.getBillingSummary).mockResolvedValue(SUMMARY);
    vi.mocked(billingApi.getLevelBills).mockResolvedValue(ROSTER);
    vi.mocked(billingApi.getStudentBill).mockResolvedValue(BILL);
    vi.mocked(billingApi.getStudentBillAdjustments).mockResolvedValue(ADJUSTMENTS);
    vi.mocked(paymentsApi.getStudentPaymentLedger).mockResolvedValue(ledger());
    vi.mocked(paymentsApi.getPendingPaymentCount).mockResolvedValue({ count: 0 });
    vi.mocked(billingApi.getBillPublication).mockResolvedValue({
      branchId: "branch-1",
      branchName: "Main Campus",
      termId: "term-1",
      termName: "First Term",
      published: false,
      publishedAt: null,
      deliveries: {
        pending: 0,
        processing: 0,
        sent: 0,
        sentWithoutBill: 0,
        cancelled: 0,
        failed: 0,
      },
    });
  });

  it("renders the roster and the summary tiles once a level is selected", async () => {
    const user = userEvent.setup();
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");

    expect(await screen.findByText("Ada Obi")).toBeInTheDocument();
    expect(screen.getByText("Bola Ade")).toBeInTheDocument();
    // Appears both in the summary StatTile and the roster's own Total column.
    expect(await screen.findAllByText("₦5,000.00")).toHaveLength(2);
  });

  it("filters the roster to pupils opted into the chosen optional fee", async () => {
    const user = userEvent.setup();
    const fee = (
      id: string,
      name: string,
      compulsory: boolean,
      position: number,
    ): billingApi.FeeView => ({
      id,
      kind: "STANDARD",
      name,
      description: null,
      applicability: "TERMLY",
      termNumbers: [1],
      levels: [],
      compulsory,
      active: true,
      position,
      priceVariesByTerm: false,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    });
    vi.mocked(billingApi.listFees).mockResolvedValue([
      fee("fee-1", "Tuition", true, 0),
      fee("fee-2", "Excursion", false, 1),
      fee("fee-3", "Swimming", false, 2),
    ]);
    vi.mocked(billingApi.getLevelBills).mockResolvedValue([
      { ...ROSTER[0], selectedOptionalFeeIds: ["fee-2"] },
      ROSTER[1],
    ]);
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");
    const filter = await screen.findByLabelText("Optional fee");
    // Compulsory fees are never offered as a filter.
    expect(screen.queryByRole("option", { name: "Tuition" })).not.toBeInTheDocument();

    await user.selectOptions(filter, "fee-2");
    expect(screen.getByText("Ada Obi")).toBeInTheDocument();
    expect(screen.queryByText("Bola Ade")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2 pupils")).toBeInTheDocument();

    await user.selectOptions(filter, "fee-3");
    expect(screen.getByText("No pupils selected for this fee")).toBeInTheDocument();

    await user.selectOptions(filter, "");
    expect(screen.getByText("Ada Obi")).toBeInTheDocument();
    expect(screen.getByText("Bola Ade")).toBeInTheDocument();
  });

  it("hides the optional-fee filter when the school has no optional fees", async () => {
    const user = userEvent.setup();
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");
    expect(await screen.findByText("Ada Obi")).toBeInTheDocument();
    expect(screen.queryByLabelText("Optional fee")).not.toBeInTheDocument();
  });

  it("shows each roster row's own class, since a level can span more than one", async () => {
    const user = userEvent.setup();
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");

    expect(await screen.findByText("Primary 1A")).toBeInTheDocument();
    expect(screen.getByText("Primary 1B")).toBeInTheDocument();
  });

  it("shows a non-billable student as 'No bill' rather than omitting the row", async () => {
    const user = userEvent.setup();
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");

    expect(await screen.findByText("No bill")).toBeInTheDocument();
    expect(screen.getByText("Billed")).toBeInTheDocument();
  });

  it("clicking a roster row opens the bill preview for that student", async () => {
    const user = userEvent.setup();
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");
    await user.click(await screen.findByText("Ada Obi"));

    expect(billingApi.getStudentBill).toHaveBeenCalledWith("student-1", "term-1");
    expect(await screen.findByText(/SCH\/2026\/0001-T1/)).toBeInTheDocument();
    expect(screen.getByText("Tuition")).toBeInTheDocument();
  });

  it("shows an Advance badge for a roster row billed against an advance plan", async () => {
    const user = userEvent.setup();
    vi.mocked(billingApi.getLevelBills).mockResolvedValue([{ ...ROSTER[0], advance: true }]);
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");

    expect(await screen.findByText("Advance")).toBeInTheDocument();
  });

  it("clicking Edit bill opens the adjustments editor for that student without opening the preview", async () => {
    const user = userEvent.setup();
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");
    await user.click((await screen.findAllByRole("button", { name: "Edit bill" }))[0]);

    expect(billingApi.getStudentBillAdjustments).toHaveBeenCalledWith("student-1", "term-1");
    expect(await screen.findByText("Edit bill · Ada Obi")).toBeInTheDocument();
    expect(screen.getByText("Excursion")).toBeInTheDocument();
    expect(billingApi.getStudentBill).not.toHaveBeenCalled();
  });

  it("shows each row's paid, pending and balance with its term payment status", async () => {
    const user = userEvent.setup();
    vi.mocked(billingApi.getLevelBills).mockResolvedValue([
      ROSTER[0],
      {
        ...ROSTER[1],
        billable: true,
        total: 4000,
        confirmedPaid: 5000,
        balance: -1000,
        termPaymentStatus: "PAID_IN_FULL",
        inCredit: true,
      },
    ]);
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");

    expect(await screen.findByText("Part-paid · pending")).toBeInTheDocument();
    expect(screen.getByText("₦2,000.00")).toBeInTheDocument();
    expect(screen.getByText("+₦500.00 pending")).toBeInTheDocument();
    expect(screen.getByText("₦3,000.00")).toBeInTheDocument();
    expect(screen.getByText("Credit")).toBeInTheDocument();
    expect(screen.getByText("Credit ₦1,000.00")).toBeInTheDocument();
  });

  it("lists the student's payments in the bill preview, and voids one only with a reason", async () => {
    const user = userEvent.setup();
    vi.mocked(paymentsApi.voidAllocation).mockResolvedValue({} as paymentsApi.StaffFeePaymentView);
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");
    await user.click(await screen.findByText("Ada Obi"));

    expect(
      await screen.findByRole("button", { name: "Download receipt RCT/2026/00001" }),
    ).toBeInTheDocument();
    expect(paymentsApi.getStudentPaymentLedger).toHaveBeenCalledWith("student-1", "term-1");

    await user.click(screen.getByRole("button", { name: "Void" }));
    const confirm = screen.getByRole("button", { name: "Void payment" });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText("Reason"), "Cheque bounced");
    await user.click(confirm);

    expect(paymentsApi.voidAllocation).toHaveBeenCalledWith("alloc-1", "Cheque bounced");
    expect(await screen.findByText("Payment updated.")).toBeInTheDocument();
    expect(paymentsApi.getStudentPaymentLedger).toHaveBeenCalledTimes(2);
  });

  it("still shows a non-billable student's payments when their bill can't be loaded", async () => {
    const user = userEvent.setup();
    vi.mocked(billingApi.getStudentBill).mockRejectedValue(new Error("not billable"));
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");
    await user.click(await screen.findByText("Bola Ade"));

    expect(await screen.findByRole("button", { name: /Record payment/ })).toBeInTheDocument();
    expect(paymentsApi.getStudentPaymentLedger).toHaveBeenCalledWith("student-2", "term-1");
  });

  it("shows what each pupil owes from earlier terms, and filters to those who do", async () => {
    const user = userEvent.setup();
    vi.mocked(billingApi.getLevelBills).mockResolvedValue([
      { ...ROSTER[0], outstandingTotal: 40000, totalDue: 43000 },
      ROSTER[1],
    ]);
    render(<BillsTab />);

    await user.selectOptions(await screen.findByLabelText("Class"), "level-1");
    expect(await screen.findByText("₦40,000.00")).toBeInTheDocument();
    expect(screen.getByText("₦43,000.00")).toBeInTheDocument();
    expect(screen.getByText("Bola Ade")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Owing from earlier terms" }));
    expect(screen.getByText("Ada Obi")).toBeInTheDocument();
    expect(screen.queryByText("Bola Ade")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2 pupils")).toBeInTheDocument();
  });
});
