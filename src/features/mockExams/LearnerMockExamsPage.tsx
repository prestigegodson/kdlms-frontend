import { GraduationCap } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";

/** Where a learner's mock exams will be listed. Empty until packages can be bought. */
export function LearnerMockExamsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Mock exams"
        description="Practise for your exams and see which topics to work on."
      />
      <EmptyState
        icon={GraduationCap}
        title="No mock exams yet"
        description="Mock exams will show up here when they're available."
      />
    </div>
  );
}
