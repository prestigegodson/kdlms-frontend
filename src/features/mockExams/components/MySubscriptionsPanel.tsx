import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { listMyMockExamPayments, type MockExamPayment } from "@/api/mockExamPayments";
import { listMyMockExamSubscriptions, type MockExamSubscription } from "@/api/mockExams";
import type { Page } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import {
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_VARIANT,
} from "@/features/subscriptionBilling/paymentStatus";
import { formatMoney, fromMinor } from "@/utils/currency";
import { formatInstant, formatLongDate } from "@/utils/date";

type State<T> =
  { kind: "loading" } | { kind: "loaded"; data: T } | { kind: "error"; message: string };

/** What the learner has, what has ended, and what they paid. */
export function MySubscriptionsPanel() {
  const [state, setState] = useState<State<MockExamSubscription[]>>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listMyMockExamSubscriptions()
      .then((data) => {
        if (!cancelled) setState({ kind: "loaded", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load your subscriptions"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      {state.kind === "loading" && <Skeleton className="h-32 w-full max-w-md" />}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.data.length === 0 && (
        <EmptyState
          icon={GraduationCap}
          title="No subscriptions yet"
          description="Packages you buy will show up here."
        />
      )}
      {state.kind === "loaded" && state.data.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {state.data.map((subscription) => (
            <li key={subscription.id}>
              <Card className="h-full space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 break-words font-display text-lg font-medium text-slate-900">
                    {subscription.packageName}
                  </h2>
                  {subscription.live ? (
                    <Badge variant="success">Active</Badge>
                  ) : (
                    <Badge>Ended</Badge>
                  )}
                </div>
                <p className="text-sm text-slate-700">{subscription.exams.join(", ")}</p>
                <p className="text-sm text-slate-500">
                  {subscription.live ? "Access until" : "Ended on"}{" "}
                  {formatLongDate(subscription.endDate)}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <PaymentHistory />
    </div>
  );
}

function PaymentHistory() {
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State<Page<MockExamPayment>>>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    listMyMockExamPayments(pageIndex)
      .then((data) => {
        if (!cancelled) setState({ kind: "loaded", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load your payments"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pageIndex]);

  if (state.kind === "loaded" && state.data.totalElements === 0) return null;
  return (
    <section aria-labelledby="mock-payments-heading" className="space-y-3">
      <h2 id="mock-payments-heading" className="text-base font-semibold text-slate-900">
        Payment history
      </h2>
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={5} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && (
        <>
          <Card className="p-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Date</TableHeaderCell>
                  <TableHeaderCell>Package</TableHeaderCell>
                  <TableHeaderCell numeric>Amount</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Reference</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.data.content.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell label="Date">
                      {formatInstant(payment.paidAt ?? payment.createdAt)}
                    </TableCell>
                    <TableCell label="Package">{payment.packageName}</TableCell>
                    <TableCell label="Amount" numeric>
                      {formatMoney(fromMinor(payment.amountMinor), payment.currency)}
                    </TableCell>
                    <TableCell label="Status">
                      <Badge variant={PAYMENT_STATUS_VARIANT[payment.status]}>
                        {PAYMENT_STATUS_LABEL[payment.status]}
                      </Badge>
                    </TableCell>
                    <TableCell
                      label="Reference"
                      className="break-all font-mono text-xs text-slate-500"
                    >
                      {payment.reference}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={state.data} onPageChange={setPageIndex} />
        </>
      )}
    </section>
  );
}
