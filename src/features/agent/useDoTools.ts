import type { Role } from "@/api/types";
import { doTools } from "@/features/agent/doTools";
import type { AgentTool } from "@/features/agent/runAgent";
import { useFeatureStore } from "@/stores/featureStore";
import { useTeacherScopeStore } from "@/stores/teacherScopeStore";

/** The Do tools for the signed-in user. None for a tutor yet. */
export function useDoTools(role: Role): AgentTool[] {
  const scope = useTeacherScopeStore((state) => state.capabilities);
  const billing = useFeatureStore((state) => state.billing);
  const communication = useFeatureStore((state) => state.communication);
  return doTools({ role, scope, billing, communication });
}
