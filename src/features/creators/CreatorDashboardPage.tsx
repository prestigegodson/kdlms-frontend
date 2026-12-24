import { PageHeader } from "@/components/ui/PageHeader";
import { useAuthStore } from "@/stores/authStore";
import { CreatorClassesCard } from "./components/CreatorClassesCard";
import { CreatorPlanCard } from "./components/CreatorPlanCard";
import { CreatorUpcomingSessions } from "./components/CreatorUpcomingSessions";

/**
 * The creator's landing page: their next sessions (Phase C7), their plan, and their
 * classes (creators.md Phase C4).
 */
export function CreatorDashboardPage() {
  const user = useAuthStore((state) => state.user);

  return (
    <div className="space-y-6">
      <PageHeader title={user ? `Welcome, ${user.firstName}` : "Dashboard"} />
      <CreatorUpcomingSessions />
      <CreatorPlanCard />
      <CreatorClassesCard />
    </div>
  );
}
