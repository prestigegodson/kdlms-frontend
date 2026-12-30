import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as mockExamPaymentsApi from "@/api/mockExamPayments";
import * as billingApi from "@/api/subscriptionBilling";
import { EMPTY_PAGE, payment } from "./fixtures";
import { PaymentTransactionsPage } from "./PaymentTransactionsPage";

vi.mock("@/api/mockExamPayments");
vi.mock("@/api/subscriptionBilling");

describe("PaymentTransactionsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists every tenant's payments and filters by status", async () => {
    vi.mocked(billingApi.listAdminPaymentTransactions).mockResolvedValue({
      ...EMPTY_PAGE,
      content: [payment({ schoolName: "Ada's Studio" })],
      totalElements: 1,
      totalPages: 1,
    });
    render(<PaymentTransactionsPage />);

    expect(await screen.findByText("Ada's Studio")).toBeInTheDocument();
    expect(screen.getByText("Paid", { selector: "span" })).toBeInTheDocument();
    expect(billingApi.listAdminPaymentTransactions).toHaveBeenCalledWith("", 0, 20);

    vi.mocked(billingApi.listAdminPaymentTransactions).mockResolvedValue(EMPTY_PAGE);
    await userEvent.selectOptions(screen.getByLabelText("Status"), "FAILED");

    expect(billingApi.listAdminPaymentTransactions).toHaveBeenLastCalledWith("FAILED", 0, 20);
    expect(await screen.findByText("No payments have this status.")).toBeInTheDocument();
  });

  it("lists learners' mock exam payments on their own tab", async () => {
    vi.mocked(billingApi.listAdminPaymentTransactions).mockResolvedValue(EMPTY_PAGE);
    vi.mocked(mockExamPaymentsApi.listAdminMockExamPayments).mockResolvedValue({
      ...EMPTY_PAGE,
      content: [
        {
          id: "t1",
          reference: "KDM-1",
          status: "SUCCESS",
          packageName: "Science",
          billingCycle: "ANNUAL",
          currency: "NGN",
          amountMinor: 150_000,
          createdAt: "2027-01-10T10:00:00Z",
          renewal: true,
          learnerName: "Olu Ade",
          learnerEmail: "olu@learner.example",
        },
      ],
      totalElements: 1,
      totalPages: 1,
    });
    render(<PaymentTransactionsPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Mock exams" }));

    expect(await screen.findByText("Olu Ade")).toBeInTheDocument();
    expect(screen.getByText("olu@learner.example")).toBeInTheDocument();
    expect(screen.getByText("One year, automatic renewal")).toBeInTheDocument();
    expect(mockExamPaymentsApi.listAdminMockExamPayments).toHaveBeenCalledWith("", 0, 20);
  });
});
