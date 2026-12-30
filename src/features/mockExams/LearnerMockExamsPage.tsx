import { useSearchParams } from "react-router";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { MyMocksPanel } from "./components/MyMocksPanel";
import { MyResultsPanel } from "./components/MyResultsPanel";
import { MySubscriptionsPanel } from "./components/MySubscriptionsPanel";
import { MyTopicsPanel } from "./components/MyTopicsPanel";
import { PackageOffersPanel } from "./components/PackageOffersPanel";
import type { LearnerTab } from "./learnerLinks";

const TABS: { value: LearnerTab; label: string }[] = [
  { value: "mocks", label: "Mock exams" },
  { value: "results", label: "My results" },
  { value: "topics", label: "My topics" },
  { value: "packages", label: "Packages" },
  { value: "subscriptions", label: "My subscriptions" },
];

/** Where a learner takes mock exams, sees their results and buys packages. The tab lives in the URL. */
export function LearnerMockExamsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(({ value }) => value === params.get("tab"))?.value ?? "mocks";

  function show(next: LearnerTab) {
    setParams(next === "mocks" ? {} : { tab: next }, { replace: true });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mock exams"
        description="Practise for your exams and see which topics to work on."
      />
      <Tabs ariaLabel="Mock exams" value={tab} onChange={show} items={TABS} />
      {tab === "mocks" && <MyMocksPanel onSeePackages={() => show("packages")} />}
      {tab === "results" && <MyResultsPanel />}
      {tab === "topics" && <MyTopicsPanel />}
      {tab === "packages" && <PackageOffersPanel />}
      {tab === "subscriptions" && <MySubscriptionsPanel />}
    </div>
  );
}
