import { CreditCard } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  listAdminMockExamPayments,
  type MockExamPayment,
  retryAdminMockExamPayment,
} from "@/api/mockExamPayments";
import type { PaymentTransactionStatus } from "@/api/subscriptionBilling";
import type { Page } from "@/api/types";
import { useAdminCan } from "@/auth/useAdminCan";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { StickySubHeader } from "@/components/ui/StickySubHeader";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { formatMoney, fromMinor } from "@/utils/currency";
import { formatInstant } from "@/utils/date";
import { PaymentDetailsModal } from "@/features/subscriptionBilling/components/PaymentDetailsModal";
import {
  PAYMENT_STATUS_LABEL,
  PAYMENT_STATUS_VARIANT,
  type RetryNotice,
  retryNotice,
} from "@/features/subscriptionBilling/paymentStatus";

const PAGE_SIZE = 20;
const STATUSES: PaymentTransactionStatus[] = ["SUCCESS", "PENDING", "FAILED", "ABANDONED"];

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<MockExamPayment> }
  | { kind: "error"; message: string };

/** Every learner's payments for mock exam packages, newest first. */
export function MockExamPaymentsPanel() {
  const canRetry = useAdminCan()("PAYMENT_RETRY");
  const [status, setStatus] = useState<PaymentTransactionStatus | "">("");
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [viewing, setViewing] = useState<MockExamPayment | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [notice, setNotice] = useState<RetryNotice | null>(null);

  useEffect(() => {
    let cancelled = false;
    listAdminMockExamPayments(status, pageIndex, PAGE_SIZE)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setState({ kind: "error", message: getErrorMessage(error, "Failed to load payments") });
      });
    return () => {
      cancelled = true;
    };
  }, [status, pageIndex, reloadKey]);

  async function retry(payment: MockExamPayment) {
    setRetrying(true);
    setNotice(null);
    try {
      const result = await retryAdminMockExamPayment(payment.reference);
      setNotice(retryNotice(result.status));
      // The last row on a filtered page is about to leave it.
      if (
        status &&
        result.status !== status &&
        state.kind === "loaded" &&
        state.page.content.length === 1 &&
        pageIndex > 0
      ) {
        setPageIndex(pageIndex - 1);
      }
    } catch (error) {
      setNotice({
        variant: "error",
        message: getErrorMessage(error, "Couldn't retry the payment"),
      });
    }
    setRetrying(false);
    // After an error too: the payment may have been settled meanwhile.
    setReloadKey((key) => key + 1);
  }

  return (
    <div className="space-y-6">
      <StickySubHeader>
        <FormField
          label="Status"
          htmlFor="payment-status"
          className="w-48"
          labelClassName="sr-only lg:not-sr-only"
        >
          <Select
            id="payment-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as PaymentTransactionStatus | "");
              setPageIndex(0);
              setNotice(null);
            }}
          >
            <option value="">All statuses</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {PAYMENT_STATUS_LABEL[value]}
              </option>
            ))}
          </Select>
        </FormField>
      </StickySubHeader>

      {notice && <Alert variant={notice.variant}>{notice.message}</Alert>}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={7} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.page.content.length === 0 && (
        <EmptyState
          icon={CreditCard}
          title="No payments"
          description={
            status
              ? "No payments have this status."
              : "Payments appear here once a learner buys a mock exam package."
          }
        />
      )}
      {state.kind === "loaded" && state.page.content.length > 0 && (
        <>
          <Card className="p-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Date</TableHeaderCell>
                  <TableHeaderCell>Learner</TableHeaderCell>
                  <TableHeaderCell>Package</TableHeaderCell>
                  <TableHeaderCell numeric>Amount</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Reference</TableHeaderCell>
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.page.content.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell label="Date">
                      {formatInstant(payment.paidAt ?? payment.createdAt)}
                    </TableCell>
                    <TableCell label="Learner" className="font-medium text-slate-900">
                      {payment.learnerName ?? "—"}
                      <span className="block break-all text-xs font-normal text-slate-500">
                        {payment.learnerEmail}
                      </span>
                    </TableCell>
                    <TableCell label="Package">
                      {payment.packageName}
                      <span className="block text-xs text-slate-500">
                        {payment.billingCycle === "ANNUAL" ? "One year" : "One month"}
                        {payment.renewal && ", automatic renewal"}
                      </span>
                    </TableCell>
                    <TableCell label="Amount" numeric>
                      {formatMoney(fromMinor(payment.amountMinor), payment.currency)}
                    </TableCell>
                    <TableCell label="Status">
                      <Badge variant={PAYMENT_STATUS_VARIANT[payment.status]}>
                        {PAYMENT_STATUS_LABEL[payment.status]}
                      </Badge>
                      {payment.status === "FAILED" && payment.gatewayMessage && (
                        <p className="mt-1 text-xs text-slate-500">{payment.gatewayMessage}</p>
                      )}
                    </TableCell>
                    <TableCell label="Reference" className="font-mono text-xs text-slate-500">
                      {payment.reference}
                    </TableCell>
                    <TableCell label="Actions">
                      <ActionMenu
                        ariaLabel={`Actions for ${payment.reference}`}
                        items={[
                          { label: "View", onSelect: () => setViewing(payment) },
                          ...(canRetry && payment.status === "PENDING"
                            ? [
                                {
                                  label: "Retry",
                                  disabled: retrying,
                                  onSelect: () => void retry(payment),
                                },
                              ]
                            : []),
                        ]}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination
            page={state.page}
            onPageChange={(page) => {
              setPageIndex(page);
              setNotice(null);
            }}
          />
        </>
      )}

      {viewing && (
        <PaymentDetailsModal
          payment={viewing}
          payerLabel="Learner"
          payer={
            <>
              {viewing.learnerName ?? "—"}
              <span className="block break-all text-xs text-slate-500">{viewing.learnerEmail}</span>
            </>
          }
          productLabel="Package"
          product={viewing.packageName}
          renewal={viewing.renewal}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}
