import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as paymentsApi from "@/api/mockExamPayments";
import * as api from "@/api/mockExams";
import { MySubscriptionsPanel } from "./components/MySubscriptionsPanel";
import { PackageOffersPanel } from "./components/PackageOffersPanel";
import { LearnerMockExamsPage } from "./LearnerMockExamsPage";
import { MockExamPaymentPage } from "./MockExamPaymentPage";

vi.mock("@/api/mockExams");
vi.mock("@/api/mockExamPayments");

const OFFER: api.MockExamPackageOffer = {
  id: "p1",
  name: "Science",
  exams: [
    { id: "e1", name: "JAMB", logoFileId: "f1" },
    { id: "e2", name: "WAEC" },
  ],
  renewalFailing: false,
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
  renewal: false,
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
    expect(screen.getByText(/15,000.* every year until you cancel/)).toBeInTheDocument();
    expect(screen.getByText(/card is saved and charged again/)).toBeInTheDocument();

    const pay = screen.getByRole("button", { name: /^Pay .*15,000/ });
    await userEvent.click(pay);
    expect(await screen.findByText("You already have this package.")).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();

    await userEvent.click(pay);
    await waitFor(() => expect(redirect).toHaveBeenCalledWith("https://paystack.example/x"));
    expect(paymentsApi.startMockExamCheckout).toHaveBeenLastCalledWith("p1", "ANNUAL", "NGN");
  });

  it("shows the logos of the exams that have one", async () => {
    vi.mocked(api.listMyMockExamPackages).mockResolvedValue([OFFER]);
    render(<PackageOffersPanel />);
    expect((await screen.findByText("JAMB")).closest("li")!.querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("/exams/e1/logo?v=f1"),
    );
    expect(screen.getByText("WAEC").closest("li")!.querySelector("img")).toBeNull();
  });

  it("doesn't sell a package the learner already has", async () => {
    vi.mocked(api.listMyMockExamPackages).mockResolvedValue([
      { ...OFFER, subscribedUntil: "2027-02-10" },
    ]);
    render(<PackageOffersPanel />);
    expect(await screen.findByText(/You have access until/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Get Science/ })).not.toBeInTheDocument();
  });

  it("lets a learner whose renewal is failing pay again", async () => {
    vi.mocked(api.listMyMockExamPackages).mockResolvedValue([
      { ...OFFER, subscribedUntil: "2027-02-10", renewalFailing: true },
    ]);
    render(<PackageOffersPanel />);
    expect(await screen.findByText(/renewal hasn't gone through/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Get Science monthly" })).toBeInTheDocument();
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
  function renderPage(url: string) {
    const router = createMemoryRouter([{ path: "/mocks", element: <LearnerMockExamsPage /> }], {
      initialEntries: [url],
    });
    render(<RouterProvider router={router} />);
  }

  it("lists the mocks of the exam and subject in the URL", async () => {
    vi.mocked(api.listMyExams).mockResolvedValue([
      { id: "e1", name: "JAMB", subjects: [{ id: "s1", name: "Physics" }] },
      {
        id: "e2",
        name: "WAEC",
        logoFileId: "f2",
        subjects: [
          { id: "s1", name: "Physics" },
          { id: "s2", name: "Biology" },
        ],
      },
    ]);
    vi.mocked(api.listMyMocks).mockResolvedValue({
      content: [
        { id: "m1", title: "Mock 1", durationMinutes: 60, questionCount: 40, attemptId: "a1" },
      ],
      totalElements: 1,
      totalPages: 1,
      number: 0,
      size: 20,
    });
    renderPage("/mocks?exam=e2&subject=s2");

    expect(await screen.findByRole("link", { name: /Mock 1.*In progress/ })).toHaveAttribute(
      "href",
      "/learner/mock-exams/m1",
    );
    expect(document.querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("/exams/e2/logo?v=f2"),
    );
    expect(api.listMyMocks).toHaveBeenLastCalledWith("e2", "s2", 0);
    await userEvent.selectOptions(screen.getByLabelText("Exam"), "JAMB");
    await waitFor(() => expect(api.listMyMocks).toHaveBeenLastCalledWith("e1", "s1", 0));
  });

  it("lists results with unfinished attempts to resume", async () => {
    const attempt = {
      title: "Mock 1",
      examName: "JAMB",
      subjectName: "Physics",
      startedAt: "2027-01-10T10:00:00Z",
      totalPoints: 40,
      autoSubmitted: false,
    };
    vi.mocked(api.listMyMockAttempts).mockResolvedValue({
      content: [
        { ...attempt, id: "a2" },
        {
          ...attempt,
          id: "a1",
          submittedAt: "2027-01-09T10:00:00Z",
          score: 30,
          autoSubmitted: true,
        },
      ],
      totalElements: 2,
      totalPages: 1,
      number: 0,
      size: 20,
    });
    renderPage("/mocks?tab=results");
    expect(await screen.findByRole("link", { name: "Resume Mock 1" })).toHaveAttribute(
      "href",
      "/learner/mock-exams/attempts/a2",
    );
    expect(screen.getByRole("link", { name: "Review Mock 1" })).toBeInTheDocument();
    expect(screen.getByText("30/40 (75%)")).toBeInTheDocument();
    expect(screen.getByText("Time ran out")).toBeInTheDocument();
  });

  it("marks struggling topics and links to their failed questions", async () => {
    vi.mocked(api.listMyAttemptedExams).mockResolvedValue([
      { id: "e1", name: "JAMB", subjects: [{ id: "s1", name: "Physics" }] },
      { id: "e2", name: "WAEC", subjects: [{ id: "s1", name: "Physics" }] },
    ]);
    vi.mocked(api.listMyTopicScores).mockResolvedValue([
      { topicId: "t2", name: "Waves", correct: 0, total: 1, percent: 0, struggling: false },
      { topicId: "t1", name: "Mechanics", correct: 1, total: 5, percent: 20, struggling: true },
      { correct: 0, total: 4, percent: 0, struggling: false },
    ]);
    renderPage("/mocks?tab=topics");
    expect(
      await screen.findByRole("link", { name: "See failed Mechanics questions" }),
    ).toHaveAttribute("href", "/learner/mock-exams/topics/t1?exam=e1&subject=s1");
    expect(screen.getAllByText("Struggling")).toHaveLength(1);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("Other")).toBeInTheDocument();

    // Changing the exam stays on this tab.
    await userEvent.selectOptions(screen.getByLabelText("Exam"), "WAEC");
    await waitFor(() => expect(api.listMyTopicScores).toHaveBeenLastCalledWith("e2", "s1"));
    expect(screen.getByRole("tab", { name: "My topics" })).toHaveAttribute("aria-selected", "true");
  });

  it("says when there are no topics yet", async () => {
    vi.mocked(api.listMyAttemptedExams).mockResolvedValue([]);
    renderPage("/mocks?tab=topics");
    expect(await screen.findByText("No topics yet")).toBeInTheDocument();
  });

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
        accessUntil: "2027-02-10",
        live: true,
        renewing: true,
        renewalFailing: false,
        canResume: false,
        currency: "NGN",
        amountMinor: 150_000,
      },
      {
        id: "s2",
        packageId: "p2",
        packageName: "Arts",
        exams: ["JAMB"],
        billingCycle: "MONTHLY",
        startDate: "2026-01-10",
        endDate: "2026-02-10",
        accessUntil: "2026-02-10",
        live: false,
        renewing: false,
        renewalFailing: false,
        canResume: false,
      },
    ]);
    vi.mocked(paymentsApi.listMyMockExamPayments).mockResolvedValue(paymentPage([PAYMENT]));
    vi.mocked(api.listMyExams).mockResolvedValue([]);
    renderPage("/mocks");
    expect(await screen.findByText("No mock exams yet")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "See packages" }));
    expect(screen.getByRole("tab", { name: "Packages" })).toHaveAttribute("aria-selected", "true");

    await userEvent.click(screen.getByRole("tab", { name: "My subscriptions" }));
    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Ended")).toBeInTheDocument();
    expect(await screen.findByText("KDM-1")).toBeInTheDocument();
  });
});

describe("MySubscriptionsPanel", () => {
  const SUBSCRIPTION: api.MockExamSubscription = {
    id: "s1",
    packageId: "p1",
    packageName: "Science",
    exams: ["WAEC"],
    billingCycle: "MONTHLY",
    startDate: "2099-01-10",
    endDate: "2099-02-10",
    accessUntil: "2099-02-10",
    live: true,
    renewing: true,
    renewalFailing: false,
    canResume: false,
    currency: "NGN",
    amountMinor: 150_000,
  };

  beforeEach(() => {
    vi.mocked(paymentsApi.listMyMockExamPayments).mockResolvedValue(
      paymentPage([{ ...PAYMENT, renewal: true }]),
    );
  });

  it("cancels and resumes renewal after confirming", async () => {
    vi.mocked(api.listMyMockExamSubscriptions)
      .mockResolvedValueOnce([SUBSCRIPTION])
      .mockResolvedValue([{ ...SUBSCRIPTION, renewing: false, canResume: true }]);
    vi.mocked(api.setMockExamAutoRenew).mockResolvedValue();
    render(<MySubscriptionsPanel />);
    expect(await screen.findByText(/Renews on 10 February, 2099 for .*1,500/)).toBeInTheDocument();
    expect(await screen.findByText("Automatic renewal")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Cancel renewal of Science" }));
    expect(screen.getByText(/You keep access until 10 February, 2099/)).toBeInTheDocument();
    expect(api.setMockExamAutoRenew).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Yes, cancel renewal" }));
    expect(await screen.findByText(/Won't renew/)).toBeInTheDocument();
    expect(api.setMockExamAutoRenew).toHaveBeenLastCalledWith("s1", false);

    await userEvent.click(screen.getByRole("button", { name: "Resume renewal of Science" }));
    expect(screen.getByText(/charged .*1,500.* every month until you cancel/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Resume renewal" }));
    await waitFor(() => expect(api.setMockExamAutoRenew).toHaveBeenLastCalledWith("s1", true));
  });

  it("warns that cancelling a failing renewal ends access now", async () => {
    vi.mocked(api.listMyMockExamSubscriptions).mockResolvedValue([
      { ...SUBSCRIPTION, endDate: "2020-01-10", renewalFailing: true },
    ]);
    render(<MySubscriptionsPanel />);
    expect(await screen.findByText("Payment due")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel renewal of Science" }));
    expect(screen.getByText(/your access ends now/)).toBeInTheDocument();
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
