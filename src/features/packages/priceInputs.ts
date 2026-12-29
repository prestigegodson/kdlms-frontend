import type { BillingCycle, PackagePrice } from "@/api/packages";
import { SUPPORTED_CURRENCIES, type SupportedCurrency, toMinor } from "@/utils/currency";

/** What is typed in a price form, per currency. */
export type PriceInputs = Record<SupportedCurrency, string>;
export type CyclePrices = Record<BillingCycle, PriceInputs>;

export function blankPrices(): PriceInputs {
  return Object.fromEntries(SUPPORTED_CURRENCIES.map((currency) => [currency, ""])) as PriceInputs;
}

/** Every filled-in price for `cycle`; a blank currency simply isn't offered. */
export function pricesIn(inputs: PriceInputs, cycle: BillingCycle): PackagePrice[] {
  return SUPPORTED_CURRENCIES.filter((currency) => inputs[currency].trim() !== "").map(
    (currency) => ({
      currency,
      billingCycle: cycle,
      amountMinor: toMinor(Number(inputs[currency])),
    }),
  );
}
