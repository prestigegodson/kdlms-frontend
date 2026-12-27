import type { Role } from "@/api/types";
import { can } from "@/auth/permissions";

export type BillingTab =
  "bills" | "payments" | "advance" | "prospective" | "fees" | "prices" | "transport" | "settings";

/** The Fees & Bills tabs this caller can open, in display order. */
export function billingTabs(
  role: Role | undefined,
  entitled: boolean,
): { value: BillingTab; label: string }[] {
  const all: { value: BillingTab; label: string; allowed: boolean }[] = [
    { value: "bills", label: "Bills", allowed: true },
    { value: "payments", label: "Payments", allowed: can.manageFeePayments(role, entitled) },
    { value: "advance", label: "Advance bills", allowed: can.manageAdvanceBills(role, entitled) },
    {
      value: "prospective",
      label: "Prospective bill",
      allowed: can.generateProspectiveBills(role, entitled),
    },
    { value: "fees", label: "Fees", allowed: true },
    { value: "prices", label: "Prices", allowed: can.manageFeePrices(role, entitled) },
    { value: "transport", label: "Transport", allowed: can.manageTransport(role, entitled) },
    { value: "settings", label: "Settings", allowed: can.manageBillingSettings(role, entitled) },
  ];
  return all.filter((tab) => tab.allowed).map(({ value, label }) => ({ value, label }));
}
