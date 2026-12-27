import { academicTools } from "@/features/agent/doTools/academics";
import { feeTools } from "@/features/agent/doTools/fees";
import { lookupTools } from "@/features/agent/doTools/lookups";
import { messageTools } from "@/features/agent/doTools/messages";
import type { DoContext } from "@/features/agent/doTools/records";
import { studentTools } from "@/features/agent/doTools/students";
import { tutorClassTools } from "@/features/agent/doTools/tutorClasses";
import { tutorContentTools } from "@/features/agent/doTools/tutorContent";
import { tutorLearnerTools } from "@/features/agent/doTools/tutorLearners";
import { tutorLookupTools } from "@/features/agent/doTools/tutorLookups";
import type { AgentTool } from "@/features/agent/runAgent";

/** The look-ups and changes this caller may use. The API still checks every request itself. */
export function doTools(context: DoContext): AgentTool[] {
  return [
    ...lookupTools(context),
    ...feeTools(context),
    ...studentTools(context),
    ...academicTools(context),
    ...messageTools(context),
    ...tutorLookupTools(context),
    ...tutorClassTools(context),
    ...tutorLearnerTools(context),
    ...tutorContentTools(context),
  ];
}
