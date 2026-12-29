import type { ReactNode } from "react";
import { Link } from "react-router";
import { can } from "@/auth/permissions";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuthStore } from "@/stores/authStore";
import { useFeatureStore } from "@/stores/featureStore";

/** Shows an upgrade notice in place of a school's newsletter screens when its plan lacks them. */
export function SchoolNewslettersGate({ children }: { children: ReactNode }) {
  const role = useAuthStore((state) => state.user?.role);
  const entitled = useFeatureStore((state) => state.newsletters);
  const status = useFeatureStore((state) => state.status);

  if (status !== "loaded" || can.manageSchoolNewsletters(role, entitled)) {
    return children;
  }
  return (
    <div className="space-y-6">
      <PageHeader title="Newsletters" />
      <Alert variant="info" title="Newsletters aren't in your plan">
        Upgrade your subscription to email guardians, teachers and staff from here.{" "}
        <Link to="/school/subscription" className="font-medium underline">
          See plans
        </Link>
      </Alert>
    </div>
  );
}
