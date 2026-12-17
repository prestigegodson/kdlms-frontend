import { parseAmount } from "@/features/billing/components/paymentForm/paymentAmounts";
import {
  type PaymentChildOption,
  splitAmount,
} from "@/features/billing/components/paymentForm/paymentChildren";
import { formatMoney } from "@/utils/currency";

interface AmountSplitProps {
  option: PaymentChildOption;
  amountText: string;
  currency: string;
}

/** Which terms a child's amount pays for, e.g. "₦40,000 to First Term" - nothing when it's only one bill. */
export function AmountSplit({ option, amountText, currency }: AmountSplitProps) {
  const shares = splitAmount(option, parseAmount(amountText) ?? 0);
  if (shares.length === 0) return null;
  return (
    <ul className="mt-1 text-xs text-slate-600">
      {shares.map((share) => (
        <li key={share.label}>
          {formatMoney(share.minor / 100, currency)} to {share.label}
        </li>
      ))}
    </ul>
  );
}
