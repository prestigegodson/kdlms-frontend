import { Sparkles } from "lucide-react";
import { useAgentStore } from "@/stores/agentStore";

/** The header button that shows and hides the Agent. The chat carries on while it's hidden. */
export function AgentButton() {
  const open = useAgentStore((state) => state.open);
  const running = useAgentStore((state) => state.status === "running");
  const setOpen = useAgentStore((state) => state.setOpen);

  return (
    <button
      type="button"
      aria-label="KDLMS Agent"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-slate-100 mobile:h-11 mobile:w-11 ${
        open ? "bg-brand-50 text-brand-800" : "text-slate-500 hover:text-slate-700"
      }`}
    >
      <Sparkles
        className={`h-5 w-5 ${running && !open ? "animate-pulse text-brand-500" : ""}`}
        aria-hidden="true"
      />
    </button>
  );
}
