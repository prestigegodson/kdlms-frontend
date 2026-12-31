import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as mockExamPaymentsApi from "@/api/mockExamPayments";
import * as billingApi from "@/api/subscriptionBilling";
import { EMPTY_PAGE, payment } from "./fixtures";
import { PaymentTransactionsPage } from "./PaymentTransactionsPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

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

  it("views any plan payment and retries only a pending one", async () => {
    const pending = payment({ id: "tx-2", reference: "KDL-2", status: "PENDING", paidAt: null });
    vi.mocked(billingApi.listAdminPaymentTransactions).mockResolvedValue({
      ...EMPTY_PAGE,
      content: [payment({ schoolName: "Ada's Studio" }), pending],
      totalElements: 2,
      totalPages: 1,
    });
    vi.mocked(billingApi.retryAdminPaymentTransaction).mockResolvedValueOnce({ status: "SUCCESS" });
    render(<PaymentTransactionsPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Actions for KDL-1" }));
    expect(screen.queryByRole("menuitem", { name: "Retry" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "View" }));
    const details = screen.getByRole("dialog", { name: "Payment details" });
    expect(within(details).getByText("Ada's Studio")).toBeInTheDocument();
    expect(within(details).getByText("KDL-1")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(screen.getByRole("button", { name: "Actions for KDL-2" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Retry" }));
    expect(await screen.findByText("Payment confirmed.")).toBeInTheDocument();
    expect(billingApi.retryAdminPaymentTransaction).toHaveBeenCalledWith("KDL-2");
    expect(billingApi.listAdminPaymentTransactions).toHaveBeenCalledTimes(2);

    vi.mocked(billingApi.retryAdminPaymentTransaction).mockRejectedValueOnce(new Error("down"));
    await userEvent.click(screen.getByRole("button", { name: "Actions for KDL-2" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Retry" }));
    expect(await screen.findByRole("alert")).not.toHaveTextContent("Payment confirmed.");
    expect(billingApi.listAdminPaymentTransactions).toHaveBeenCalledTimes(3);
  });

  it("views and retries a pending mock exam payment", async () => {
    vi.mocked(billingApi.listAdminPaymentTransactions).mockResolvedValue(EMPTY_PAGE);
    vi.mocked(mockExamPaymentsApi.listAdminMockExamPayments).mockResolvedValue({
      ...EMPTY_PAGE,
      content: [
        {
          id: "t2",
          reference: "KDM-2",
          status: "PENDING",
          packageName: "Science",
          billingCycle: "MONTHLY",
          currency: "NGN",
          amountMinor: 150_000,
          createdAt: "2027-01-10T10:00:00Z",
          renewal: false,
          learnerName: "Olu Ade",
          learnerEmail: "olu@learner.example",
        },
      ],
      totalElements: 1,
      totalPages: 1,
    });
    vi.mocked(mockExamPaymentsApi.retryAdminMockExamPayment).mockResolvedValue({
      status: "PENDING",
    });
    render(<PaymentTransactionsPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Mock exams" }));

    await userEvent.click(await screen.findByRole("button", { name: "Actions for KDM-2" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "View" }));
    expect(
      within(screen.getByRole("dialog", { name: "Payment details" })).getByText("Olu Ade"),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(screen.getByRole("button", { name: "Actions for KDM-2" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Retry" }));
    expect(
      await screen.findByText("Paystack hasn't confirmed this payment yet."),
    ).toBeInTheDocument();
    expect(mockExamPaymentsApi.retryAdminMockExamPayment).toHaveBeenCalledWith("KDM-2");
  });
});
