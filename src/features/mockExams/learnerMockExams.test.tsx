import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as paymentsApi from "@/api/mockExamPayments";
import * as api from "@/api/mockExams";
import { PackageOffersPanel } from "./components/PackageOffersPanel";
import { LearnerMockExamsPage } from "./LearnerMockExamsPage";
import { MockExamPaymentPage } from "./MockExamPaymentPage";

vi.mock("@/api/mockExams");
vi.mock("@/api/mockExamPayments");

const OFFER: api.MockExamPackageOffer = {
  id: "p1",
  name: "Science",
  exams: ["JAMB", "WAEC"],
  prices: [
    { currency: "NGN", billingCycle: "MONTHLY", amountMinor: 150_000 },
    { currency: "NGN", billingCycle: "ANNUAL", amountMinor: 1_500_000 },
  ],
};

const PAYMENT: paymentsApi.MockExamPayment = {
  id: "t1",
  reference: "KDM-1",
  status: "SUCCESS",
  packageName: "Science",
  billingCycle: "MONTHLY",
  currency: "NGN",
  amountMinor: 150_000,
  createdAt: "2027-01-10T10:00:00Z",
};

function paymentPage(content: paymentsApi.MockExamPayment[]) {
  return { content, totalElements: content.length, totalPages: 1, number: 0, size: 10 };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PackageOffersPanel", () => {
  it("confirms the price, then goes to Paystack", async () => {
    vi.mocked(api.listMyMockExamPackages).mockResolvedValue([OFFER]);
    vi.mocked(paymentsApi.startMockExamCheckout)
      .mockRejectedValueOnce(new ApiError(422, "You already have this package."))
      .mockResolvedValue({ reference: "KDM-1", authorizationUrl: "https://paystack.example/x" });
    const redirect = vi.fn();
    render(<PackageOffersPanel redirect={redirect} />);

    await userEvent.click(await screen.findByRole("button", { name: "Get Science yearly" }));
    expect(screen.queryByLabelText("Currency")).not.toBeInTheDocument();
    expect(paymentsApi.startMockExamCheckout).not.toHaveBeenCalled();

    const pay = screen.getByRole("button", { name: /^Pay .*15,000/ });
    await userEvent.click(pay);
    expect(await screen.findByText("You already have this package.")).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();

    await userEvent.click(pay);
    await waitFor(() => expect(redirect).toHaveBeenCalledWith("https://paystack.example/x"));
    expect(paymentsApi.startMockExamCheckout).toHaveBeenLastCalledWith("p1", "ANNUAL", "NGN");
  });

  it("doesn't sell a package the learner already has", async () => {
    vi.mocked(api.listMyMockExamPackages).mockResolvedValue([
      { ...OFFER, subscribedUntil: "2027-02-10" },
    ]);
    render(<PackageOffersPanel />);
    expect(await screen.findByText(/You have access until/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Get Science/ })).not.toBeInTheDocument();
  });

  it("offers a currency choice only when packages are sold in more than one", async () => {
    vi.mocked(api.listMyMockExamPackages).mockResolvedValue([
      {
        ...OFFER,
        prices: [
          { currency: "USD", billingCycle: "MONTHLY", amountMinor: 500 },
          ...OFFER.prices.slice(0, 1),
        ],
      },
    ]);
    render(<PackageOffersPanel />);
    const currency = await screen.findByLabelText("Currency");
    expect(currency).toHaveValue("NGN");
    await userEvent.selectOptions(currency, "USD");
    expect(screen.getByText(/5\.00/)).toBeInTheDocument();
  });
});

describe("LearnerMockExamsPage", () => {
  it("lists live and ended subscriptions with past payments", async () => {
    vi.mocked(api.listMyMockExamPackages).mockResolvedValue([]);
    vi.mocked(api.listMyMockExamSubscriptions).mockResolvedValue([
      {
        id: "s1",
        packageId: "p1",
        packageName: "Science",
        exams: ["WAEC"],
        billingCycle: "MONTHLY",
        startDate: "2027-01-10",
        endDate: "2027-02-10",
        live: true,
      },
      {
        id: "s2",
        packageId: "p2",
        packageName: "Arts",
        exams: ["JAMB"],
        billingCycle: "MONTHLY",
        startDate: "2026-01-10",
        endDate: "2026-02-10",
        live: false,
      },
    ]);
    vi.mocked(paymentsApi.listMyMockExamPayments).mockResolvedValue(paymentPage([PAYMENT]));
    render(<LearnerMockExamsPage />);
    expect(await screen.findByText("No mock exams yet")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "My subscriptions" }));
    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Ended")).toBeInTheDocument();
    expect(await screen.findByText("KDM-1")).toBeInTheDocument();
  });
});

describe("MockExamPaymentPage", () => {
  function renderAt(url: string) {
    const router = createMemoryRouter([{ path: "/pay", element: <MockExamPaymentPage /> }], {
      initialEntries: [url],
    });
    render(<RouterProvider router={router} />);
  }

  it("shows what a confirmed payment bought", async () => {
    vi.mocked(paymentsApi.getMyMockExamPayment).mockResolvedValue(PAYMENT);
    renderAt("/pay?trxref=KDM-1&reference=KDM-1");
    expect(await screen.findByText("Payment received")).toBeInTheDocument();
    expect(paymentsApi.getMyMockExamPayment).toHaveBeenCalledWith("KDM-1");
  });

  it("waits while pending and explains a failure", async () => {
    vi.mocked(paymentsApi.getMyMockExamPayment).mockResolvedValue({
      ...PAYMENT,
      status: "FAILED",
      gatewayMessage: "Declined.",
    });
    renderAt("/pay?reference=KDM-1");
    expect(screen.getByText("Confirming your payment…")).toBeInTheDocument();
    expect(await screen.findByText("Payment not completed")).toBeInTheDocument();
    expect(screen.getByText(/Declined\./)).toBeInTheDocument();
  });
});
