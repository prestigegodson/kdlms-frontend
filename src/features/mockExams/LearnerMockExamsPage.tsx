import { useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { MySubscriptionsPanel } from "./components/MySubscriptionsPanel";
import { PackageOffersPanel } from "./components/PackageOffersPanel";

type LearnerTab = "packages" | "subscriptions";

/** Where a learner buys packages of mock exams and sees what they have. */
export function LearnerMockExamsPage() {
  const [tab, setTab] = useState<LearnerTab>("packages");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Mock exams"
        description="Practise for your exams and see which topics to work on."
      />
      <Tabs
        ariaLabel="Mock exams"
        value={tab}
        onChange={setTab}
        items={[
          { value: "packages", label: "Packages" },
          { value: "subscriptions", label: "My subscriptions" },
        ]}
      />
      {tab === "packages" ? <PackageOffersPanel /> : <MySubscriptionsPanel />}
    </div>
  );
}
