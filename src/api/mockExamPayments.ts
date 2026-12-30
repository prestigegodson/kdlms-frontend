import { apiFetch } from "@/api/client";
import type { BillingCycle } from "@/api/packages";
import type { PaymentRetryResult, PaymentTransactionStatus } from "@/api/subscriptionBilling";
import type { Page } from "@/api/types";
import type { SupportedCurrency } from "@/utils/currency";

/** Learners paying for mock exam packages through Paystack. */

/** Mirrors backend payment.application.port.in.MockExamPaymentView. */
export interface MockExamPayment {
  id: string;
  reference: string;
  status: PaymentTransactionStatus;
  packageName: string;
  billingCycle: BillingCycle;
  currency: SupportedCurrency;
  amountMinor: number;
  gatewayMessage?: string;
  paidAt?: string;
  createdAt: string;
  /** The saved card was charged automatically. */
  renewal: boolean;
  /** For the system admin only. */
  learnerName?: string;
  learnerEmail?: string;
}

const MY_PAYMENTS = "/api/v1/me/mock-exam-payments";

/** The server sets the price. Send the browser to `authorizationUrl` to pay. */
export function startMockExamCheckout(
  packageId: string,
  billingCycle: BillingCycle,
  currency: SupportedCurrency,
): Promise<{ reference: string; authorizationUrl: string }> {
  return apiFetch<{ reference: string; authorizationUrl: string }>(MY_PAYMENTS, {
    method: "POST",
    body: JSON.stringify({ packageId, billingCycle, currency }),
  });
}

/** Reading a payment never grants anything. */
export function getMyMockExamPayment(reference: string): Promise<MockExamPayment> {
  return apiFetch<MockExamPayment>(`${MY_PAYMENTS}/${encodeURIComponent(reference)}`);
}

/** Newest first. */
export function listMyMockExamPayments(page = 0, size = 10): Promise<Page<MockExamPayment>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  return apiFetch<Page<MockExamPayment>>(`${MY_PAYMENTS}?${params}`);
}

/** Every learner's, newest first. An empty `status` means any. */
export function listAdminMockExamPayments(
  status: PaymentTransactionStatus | "",
  page = 0,
  size = 20,
): Promise<Page<MockExamPayment>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (status) params.set("status", status);
  return apiFetch<Page<MockExamPayment>>(`/api/v1/admin/payments/mock-exams?${params}`);
}

/** Asks Paystack for a pending payment's latest result. Never charges anyone. */
export function retryAdminMockExamPayment(reference: string): Promise<PaymentRetryResult> {
  return apiFetch<PaymentRetryResult>(
    `/api/v1/admin/payments/mock-exams/${encodeURIComponent(reference)}/retry`,
    { method: "POST" },
  );
}
