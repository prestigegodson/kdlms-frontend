import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { listMyMockExamPayments, type MockExamPayment } from "@/api/mockExamPayments";
import {
  listMyMockExamSubscriptions,
  type MockExamSubscription,
  setMockExamAutoRenew,
} from "@/api/mockExams";
import type { Page } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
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
import { formatInstant, formatLongDate, todayIso } from "@/utils/date";

type State<T> =
  { kind: "loading" } | { kind: "loaded"; data: T } | { kind: "error"; message: string };

function priceOf({ amountMinor, currency }: MockExamSubscription): string {
  return amountMinor && currency ? formatMoney(fromMinor(amountMinor), currency) : "";
}

function renewalText(subscription: MockExamSubscription): string {
  const until = formatLongDate(subscription.accessUntil);
  if (!subscription.live) return `Ended on ${until}`;
  if (subscription.renewalFailing) {
    return `We haven't been able to charge your card ${priceOf(subscription)} yet. We'll keep trying, and you have access until ${until}. You can also pay with another card under Packages.`;
  }
  if (subscription.renewing) return `Renews on ${until} for ${priceOf(subscription)}`;
  return `Won't renew. Access until ${until}`;
}

function cancelText({ endDate }: MockExamSubscription): string {
  return endDate < todayIso()
    ? "The period you paid for is over, so your access ends now. Your card won't be charged again."
    : `Your card won't be charged again. You keep access until ${formatLongDate(endDate)}.`;
}

/** What the learner has, what has ended, and what they paid. */
export function MySubscriptionsPanel() {
  const [state, setState] = useState<State<MockExamSubscription[]>>({ kind: "loading" });
  const [changing, setChanging] = useState<MockExamSubscription | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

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
  }, [reloadToken]);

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
                  {subscription.live && subscription.renewalFailing ? (
                    <Badge variant="warning">Payment due</Badge>
                  ) : subscription.live ? (
                    <Badge variant="success">Active</Badge>
                  ) : (
                    <Badge>Ended</Badge>
                  )}
                </div>
                <p className="text-sm text-slate-700">{subscription.exams.join(", ")}</p>
                <p className="text-sm text-slate-500">{renewalText(subscription)}</p>
                {subscription.live && (subscription.renewing || subscription.canResume) && (
                  <Button
                    variant="secondary"
                    aria-label={`${subscription.renewing ? "Cancel" : "Resume"} renewal of ${subscription.packageName}`}
                    onClick={() => setChanging(subscription)}
                  >
                    {subscription.renewing ? "Cancel renewal" : "Resume renewal"}
                  </Button>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {changing && (
        <ConfirmDialog
          title={changing.renewing ? "Cancel renewal?" : "Resume renewal?"}
          message={
            changing.renewing
              ? cancelText(changing)
              : `Your saved card will be charged ${priceOf(changing)} on ${formatLongDate(changing.endDate)}, then every ${changing.billingCycle === "ANNUAL" ? "year" : "month"} until you cancel.`
          }
          confirmLabel={changing.renewing ? "Yes, cancel renewal" : "Resume renewal"}
          variant={changing.renewing ? "danger" : "default"}
          onConfirm={async () => {
            await setMockExamAutoRenew(changing.id, !changing.renewing);
            setChanging(null);
            setReloadToken((token) => token + 1);
          }}
          onClose={() => setChanging(null)}
        />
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
                    <TableCell label="Package">
                      <div>
                        {payment.packageName}
                        {payment.renewal && (
                          <span className="block text-xs text-slate-500">Automatic renewal</span>
                        )}
                      </div>
                    </TableCell>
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
