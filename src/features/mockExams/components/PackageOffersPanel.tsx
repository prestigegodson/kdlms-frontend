import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { startMockExamCheckout } from "@/api/mockExamPayments";
import { listMyMockExamPackages, type MockExamPackageOffer } from "@/api/mockExams";
import type { PackagePrice } from "@/api/packages";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  formatMoney,
  fromMinor,
  SUPPORTED_CURRENCIES,
  type SupportedCurrency,
} from "@/utils/currency";
import { formatLongDate, toIso } from "@/utils/date";
import { ExamLogo } from "./ExamLogo";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; offers: MockExamPackageOffer[] }
  | { kind: "error"; message: string };

function priceText({ amountMinor, currency }: PackagePrice): string {
  return formatMoney(fromMinor(amountMinor), currency);
}

/** When a package bought today is next charged: the same day next month or year, or that month's last day. */
function firstRenewal(yearly: boolean): string {
  const today = new Date();
  const months = today.getMonth() + (yearly ? 12 : 1);
  const lastDay = new Date(today.getFullYear(), months + 1, 0).getDate();
  return toIso(new Date(today.getFullYear(), months, Math.min(today.getDate(), lastDay)));
}

interface PackageOffersPanelProps {
  /** Where to send the browser for payment - `window.location.assign` outside tests. */
  redirect?: (url: string) => void;
}

/** The packages on sale. Choosing a price confirms it, then goes to Paystack. */
export function PackageOffersPanel({
  redirect = (url) => window.location.assign(url),
}: PackageOffersPanelProps) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [chosenCurrency, setChosenCurrency] = useState<SupportedCurrency | null>(null);
  const [buying, setBuying] = useState<{ offer: MockExamPackageOffer; price: PackagePrice } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    listMyMockExamPackages()
      .then((offers) => {
        if (!cancelled) setState({ kind: "loaded", offers });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the packages"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") return <Skeleton className="h-48 w-full max-w-md" />;
  if (state.kind === "error") return <Alert variant="error">{state.message}</Alert>;
  if (state.offers.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No mock exams yet"
        description="Mock exam packages will show up here when they're available."
      />
    );
  }

  const currencies = SUPPORTED_CURRENCIES.filter((code) =>
    state.offers.some((offer) => offer.prices.some((price) => price.currency === code)),
  );
  const currency = chosenCurrency ?? currencies[0];

  return (
    <div className="space-y-4">
      {currencies.length > 1 && (
        <FormField label="Currency" htmlFor="mock-currency" className="w-32">
          <Select
            id="mock-currency"
            value={currency}
            onChange={(event) => setChosenCurrency(event.target.value as SupportedCurrency)}
          >
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {state.offers.map((offer) => {
          const prices = offer.prices.filter((price) => price.currency === currency);
          return (
            <li key={offer.id}>
              <Card className="flex h-full flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 break-words font-display text-lg font-medium text-slate-900">
                    {offer.name}
                  </h2>
                  {offer.subscribedUntil &&
                    (offer.renewalFailing ? (
                      <Badge variant="warning">Payment due</Badge>
                    ) : (
                      <Badge variant="success">Subscribed</Badge>
                    ))}
                </div>
                {offer.description && (
                  <p className="break-words text-sm text-slate-600">{offer.description}</p>
                )}
                <ul className="flex-1 space-y-1 text-sm text-slate-700">
                  {offer.exams.map(({ id, name, logoFileId }) => (
                    <li key={id} className="flex items-center">
                      <span className="mr-3 flex shrink-0">
                        {logoFileId ? (
                          <ExamLogo examId={id} logoFileId={logoFileId} size="sm" />
                        ) : (
                          "•"
                        )}
                      </span>
                      <span className="min-w-0 break-words">{name}</span>
                    </li>
                  ))}
                </ul>
                {offer.renewalFailing && (
                  <p className="text-sm text-slate-600">
                    Your renewal hasn't gone through. You have access until{" "}
                    {formatLongDate(offer.subscribedUntil)}. You can pay with another card.
                  </p>
                )}
                {offer.subscribedUntil && !offer.renewalFailing ? (
                  <p className="text-sm text-slate-600">
                    You have access until {formatLongDate(offer.subscribedUntil)}.
                  </p>
                ) : prices.length === 0 ? (
                  <p className="text-sm text-slate-500">Not available in {currency}.</p>
                ) : (
                  prices.map((price) => {
                    const yearly = price.billingCycle === "ANNUAL";
                    return (
                      <div
                        key={price.billingCycle}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <p className="font-semibold text-slate-900">
                          {priceText(price)}
                          <span className="text-sm font-normal text-slate-500">
                            {yearly ? " / year" : " / month"}
                          </span>
                        </p>
                        <Button
                          variant={yearly ? "secondary" : "primary"}
                          aria-label={`Get ${offer.name} ${yearly ? "yearly" : "monthly"}`}
                          onClick={() => setBuying({ offer, price })}
                        >
                          {yearly ? "Pay yearly" : "Pay monthly"}
                        </Button>
                      </div>
                    );
                  })
                )}
              </Card>
            </li>
          );
        })}
      </ul>
      {buying && (
        <ConfirmDialog
          title={`Get ${buying.offer.name}`}
          message={
            <div className="space-y-2">
              <p>
                {priceText(buying.price)} every{" "}
                {buying.price.billingCycle === "ANNUAL" ? "year" : "month"} until you cancel, for
                access to:
              </p>
              <ul className="space-y-1">
                {buying.offer.exams.map(({ id, name }) => (
                  <li key={id}>• {name}</li>
                ))}
              </ul>
              <p>
                You'll pay by card on Paystack's secure page. Your card is saved and charged again
                automatically
                {buying.offer.renewalFailing
                  ? " when each period ends."
                  : `, first on ${formatLongDate(firstRenewal(buying.price.billingCycle === "ANNUAL"))}.`}
              </p>
              <p>
                You can cancel at any time under My subscriptions, and you keep access until the end
                of the period you paid for.
              </p>
            </div>
          }
          confirmLabel={`Pay ${priceText(buying.price)}`}
          onConfirm={async () => {
            const { authorizationUrl } = await startMockExamCheckout(
              buying.offer.id,
              buying.price.billingCycle,
              buying.price.currency,
            );
            redirect(authorizationUrl);
          }}
          onClose={() => setBuying(null)}
        />
      )}
    </div>
  );
}
