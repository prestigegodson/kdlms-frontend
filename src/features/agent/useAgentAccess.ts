import { can } from "@/auth/permissions";
import { useAuthStore } from "@/stores/authStore";
import { useCreatorPlanStore } from "@/stores/creatorPlanStore";
import { useFeatureStore } from "@/stores/featureStore";

/** Whether the signed-in user can use the Agent. A tutor's entitlement is on their plan, a school's in its features. */
export function useAgentAccess(): boolean {
  const role = useAuthStore((state) => state.user?.role);
  const school = useFeatureStore((state) => state.aiAgent);
  const tutor = useCreatorPlanStore((state) => state.plan?.aiAgent ?? false);
  return can.useAgent(role, role === "CREATOR" ? tutor : school);
}
