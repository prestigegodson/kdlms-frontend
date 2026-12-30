import type { ReactNode } from "react";
import type { BillingCycle } from "@/api/packages";
import type { PaymentTransactionStatus } from "@/api/subscriptionBilling";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { formatMoney, fromMinor, type SupportedCurrency } from "@/utils/currency";
import { formatInstant } from "@/utils/date";
import { PAYMENT_STATUS_LABEL, PAYMENT_STATUS_VARIANT } from "../paymentStatus";

interface PaymentDetailsModalProps {
  payment: {
    reference: string;
    status: PaymentTransactionStatus;
    billingCycle: BillingCycle;
    currency: SupportedCurrency;
    amountMinor: number;
    discountMinor?: number;
    gatewayMessage?: string | null;
    paidAt?: string | null;
    createdAt: string;
  };
  payerLabel: string;
  payer: ReactNode;
  productLabel: string;
  product: string;
  renewal: boolean;
  onClose: () => void;
}

/** One payment in full, for the system admin. */
export function PaymentDetailsModal({
  payment,
  payerLabel,
  payer,
  productLabel,
  product,
  renewal,
  onClose,
}: PaymentDetailsModalProps) {
  return (
    <Modal open onClose={onClose} title="Payment details" size="lg">
      <dl className="divide-y divide-slate-100 text-sm">
        <Detail label="Status">
          <Badge variant={PAYMENT_STATUS_VARIANT[payment.status]}>
            {PAYMENT_STATUS_LABEL[payment.status]}
          </Badge>
        </Detail>
        {payment.gatewayMessage && (
          <Detail label="Paystack message">{payment.gatewayMessage}</Detail>
        )}
        <Detail label={payerLabel}>{payer}</Detail>
        <Detail label={productLabel}>{product}</Detail>
        <Detail label="Billing cycle">
          {payment.billingCycle === "ANNUAL" ? "Yearly" : "Monthly"}
        </Detail>
        <Detail label="Type">{renewal ? "Automatic renewal" : "Checkout"}</Detail>
        <Detail label="Amount">
          {formatMoney(fromMinor(payment.amountMinor), payment.currency)}
        </Detail>
        {!!payment.discountMinor && (
          <Detail label="Coupon discount">
            {formatMoney(fromMinor(payment.discountMinor), payment.currency)}
          </Detail>
        )}
        <Detail label="Created">{formatInstant(payment.createdAt)}</Detail>
        <Detail label="Paid">{payment.paidAt ? formatInstant(payment.paidAt) : "—"}</Detail>
        <Detail label="Reference">
          <span className="font-mono text-xs">{payment.reference}</span>
        </Detail>
      </dl>
    </Modal>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right text-slate-900">{children}</dd>
    </div>
  );
}
