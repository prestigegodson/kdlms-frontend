import type { Role } from "@/api/types";
import { doTools } from "@/features/agent/doTools";
import type { AgentTool } from "@/features/agent/runAgent";
import { useOpenPath } from "@/features/agent/useOpenPath";
import { useCreatorPlanStore } from "@/stores/creatorPlanStore";
import { useFeatureStore } from "@/stores/featureStore";
import { useTeacherScopeStore } from "@/stores/teacherScopeStore";

/** The Do tools for the signed-in user. */
export function useDoTools(role: Role): AgentTool[] {
  const scope = useTeacherScopeStore((state) => state.capabilities);
  const billing = useFeatureStore((state) => state.billing);
  const communication = useFeatureStore((state) => state.communication);
  const plan = useCreatorPlanStore((state) => state.plan);
  const openPath = useOpenPath();
  return doTools({ role, scope, billing, communication, plan, openPath });
}
