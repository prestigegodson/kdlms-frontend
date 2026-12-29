import { CheckCircle2, Clock, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { getMyMockExamPayment } from "@/api/mockExamPayments";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { useTransactionPoll } from "@/features/subscriptionBilling/useTransactionPoll";
import { formatMoney, fromMinor } from "@/utils/currency";

function Result({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex justify-center">{icon}</div>
      <h2 className="font-display text-xl font-medium text-slate-900">{title}</h2>
      <p className="text-sm text-slate-600">{children}</p>
    </>
  );
}

/**
 * Where Paystack sends the learner back after paying for a package. It only waits for the server to
 * confirm the payment; it never grants access itself.
 */
export function MockExamPaymentPage() {
  const [params] = useSearchParams();
  // Paystack appends both `reference` and `trxref` (the same value).
  const state = useTransactionPoll(
    params.get("reference") ?? params.get("trxref"),
    getMyMockExamPayment,
  );

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <PageHeader title="Payment" backTo="/learner/mock-exams" />
      <Card className="space-y-4 text-center">
        {state.kind === "polling" && (
          <Result icon={<Spinner />} title="Confirming your payment…">
            This usually takes a few seconds. Please keep this page open.
          </Result>
        )}
        {state.kind === "settled" && state.transaction.status === "SUCCESS" && (
          <Result
            icon={<CheckCircle2 className="h-10 w-10 text-green-600" aria-hidden />}
            title="Payment received"
          >
            {formatMoney(fromMinor(state.transaction.amountMinor), state.transaction.currency)} for{" "}
            {state.transaction.packageName}. You now have access, and a receipt is on its way to
            your email.
          </Result>
        )}
        {state.kind === "settled" && state.transaction.status !== "SUCCESS" && (
          <Result
            icon={<XCircle className="h-10 w-10 text-red-600" aria-hidden />}
            title="Payment not completed"
          >
            {state.transaction.gatewayMessage ?? "Your card wasn't charged."} You can try again from
            Mock exams.
          </Result>
        )}
        {state.kind === "timeout" && (
          <Result
            icon={<Clock className="h-10 w-10 text-amber-600" aria-hidden />}
            title="Still processing"
          >
            We haven't heard back from Paystack yet. If you were charged, your access will start as
            soon as we do. You don't need to pay again.
          </Result>
        )}
        {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
        <Link
          className="inline-block text-sm font-medium text-brand-500 hover:text-brand-600"
          to="/learner/mock-exams"
        >
          Back to Mock exams
        </Link>
      </Card>
    </div>
  );
}
