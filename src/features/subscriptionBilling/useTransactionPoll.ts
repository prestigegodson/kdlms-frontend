import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import type { PaymentTransactionStatus } from "@/api/subscriptionBilling";

export const POLL_INTERVAL_MS = 3000;
/** How long the callback page waits for Paystack's webhook before saying it's still processing. */
export const POLL_TIMEOUT_MS = 2 * 60 * 1000;

interface Payment {
  status: PaymentTransactionStatus;
}

export type TransactionPollState<T extends Payment> =
  | { kind: "polling"; transaction: T | null }
  | { kind: "settled"; transaction: T }
  | { kind: "timeout"; transaction: T | null }
  | { kind: "error"; message: string };

/**
 * Polls one payment until it leaves PENDING (creators.md §6.1) - the `useBillExport` chained
 * `setTimeout` shape, never `setInterval`. Reading the payment never grants anything: the plan is
 * only ever granted by the verified webhook on the server, which this just waits for. Gives up
 * after {@link POLL_TIMEOUT_MS} without treating that as a failure. `fetchPayment` must be the same
 * function on every render.
 */
export function useTransactionPoll<T extends Payment>(
  reference: string | null,
  fetchPayment: (reference: string) => Promise<T>,
): TransactionPollState<T> {
  const [state, setState] = useState<TransactionPollState<T>>(
    reference
      ? { kind: "polling", transaction: null }
      : { kind: "error", message: "No payment reference." },
  );

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();

    async function poll() {
      try {
        const transaction = await fetchPayment(reference as string);
        if (cancelled) return;
        if (transaction.status !== "PENDING") {
          setState({ kind: "settled", transaction });
          return;
        }
        if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
          setState({ kind: "timeout", transaction });
          return;
        }
        setState({ kind: "polling", transaction });
        timeoutId = setTimeout(poll, POLL_INTERVAL_MS);
      } catch (error) {
        if (!cancelled)
          setState({
            kind: "error",
            message: getErrorMessage(error, "Couldn't check your payment."),
          });
      }
    }

    poll();
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [reference, fetchPayment]);

  return state;
}
