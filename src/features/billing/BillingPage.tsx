import { useSearchParams } from "react-router";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { billingTabs } from "@/features/billing/billingTabs";
import { BillingHelpMenu } from "@/features/billing/components/BillingHelpModal";
import { AdvanceBillsTab } from "@/features/billing/pages/AdvanceBillsTab";
import { BillsTab } from "@/features/billing/pages/BillsTab";
import { FeesTab } from "@/features/billing/pages/FeesTab";
import { PaymentsTab } from "@/features/billing/pages/PaymentsTab";
import { PricesTab } from "@/features/billing/pages/PricesTab";
import { ProspectiveBillTab } from "@/features/billing/pages/ProspectiveBillTab";
import { SettingsTab } from "@/features/billing/pages/SettingsTab";
import { TransportTab } from "@/features/billing/pages/TransportTab";
import { useAuthStore } from "@/stores/authStore";
import { useFeatureStore } from "@/stores/featureStore";
import { usePendingFeePaymentsStore } from "@/stores/pendingFeePaymentsStore";

// Bills | Advance bills | Prospective bill | Fees | Prices | Transport | Settings - the
// documented order (billing-module.md); 21B/21C shipped only the tabs they actually built rather
// than a disabled placeholder, and 21D fills Bills in first per that same convention. Advance
// bills (Phase 27) sits right after Bills since it's the same task - generating bills - just for
// a session ahead of promotion, and it now owns its own end-to-end flow (plan -> preview ->
// publish) rather than a summary card buried inside Bills. Prospective bill (Phase 42) sits right
// after Advance bills for the same reason - generating a bill, just for a child who isn't a
// `students` row at all yet, priced as a brand-new admission - a stateless one-off quote with no
// roster of its own. Transport (Phase 22) sits after Prices since it is itself a pricing screen,
// just for the school-bus fee's own axis. Payments (Phase 45I) sits right after Bills - reviewing
// what guardians paid against those bills is the other everyday half of the same job.
// The list itself is in billingTabs.ts, shared with the AI Agent.

/**
 * The school's fee catalogue and billing configuration - one page, tabbed,
 * since billing is an occasional administrative task rather than one of
 * the school portal's everyday destinations (mirrors AssessmentsPage's
 * Tabs shape). Every tab is gated by its own `can.*` predicate rather
 * than a single page-level guard, since a BRANCH_ADMIN sees Fees read-only,
 * Prices read-write (own branch), and Settings not at all. Bills itself is
 * available to anyone who can see this page at all - `can.viewBilling` is
 * already the page's own entry gate, so there is no narrower predicate for
 * this tab. `?tab=` opens a given tab; one the caller can't open falls back to Bills.
 */
export function BillingPage() {
  const role = useAuthStore((state) => state.user?.role);
  const entitled = useFeatureStore((state) => state.billing);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = billingTabs(role, entitled);
  const tab = tabs.find(({ value }) => value === searchParams.get("tab"))?.value ?? "bills";
  const pendingPayments = usePendingFeePaymentsStore((state) => state.count);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fees & Bills"
        description="Define fees, bill pupils, and review payments."
        actions={<BillingHelpMenu />}
      />

      <Tabs
        ariaLabel="Billing views"
        value={tab}
        onChange={(next) => setSearchParams({ tab: next }, { replace: true })}
        items={tabs.map((item) =>
          item.value === "payments" ? { ...item, badge: pendingPayments } : item,
        )}
      />

      {tab === "bills" && <BillsTab />}
      {tab === "payments" && <PaymentsTab />}
      {tab === "advance" && <AdvanceBillsTab />}
      {tab === "prospective" && <ProspectiveBillTab />}
      {tab === "fees" && <FeesTab />}
      {tab === "prices" && <PricesTab />}
      {tab === "transport" && <TransportTab />}
      {tab === "settings" && <SettingsTab />}
    </div>
  );
}
