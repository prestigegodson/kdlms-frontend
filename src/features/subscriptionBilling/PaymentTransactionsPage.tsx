import { useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { MockExamPaymentsPanel } from "@/features/mockExams/admin/components/MockExamPaymentsPanel";
import { PlanPaymentsPanel } from "./components/PlanPaymentsPanel";

type PaymentsTab = "plans" | "mock-exams";

/** The system admin's view of every payment made through Paystack. */
export function PaymentTransactionsPage() {
  const [tab, setTab] = useState<PaymentsTab>("plans");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        description="Payments made through Paystack: schools' and tutors' plans, and learners' mock exam packages."
      />
      <Tabs
        ariaLabel="Payments"
        value={tab}
        onChange={setTab}
        items={[
          { value: "plans", label: "Plans" },
          { value: "mock-exams", label: "Mock exams" },
        ]}
      />
      {tab === "plans" ? <PlanPaymentsPanel /> : <MockExamPaymentsPanel />}
    </div>
  );
}
