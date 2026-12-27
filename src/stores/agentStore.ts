import { create } from "zustand";
import type { AgentMessage } from "@/api/agent";

/** One message from the user and everything the Agent did to answer it. */
export interface AgentTurn {
  text: string;
  messages: AgentMessage[];
  /** Stopped or failed. Still shown, but never sent again: its tool calls may have no results. */
  failed: boolean;
}

interface AgentState {
  open: boolean;
  turns: AgentTurn[];
  status: "idle" | "running";
  error: string | null;
  /** What's typed in the message box. */
  draft: string;
  /** Messages left this month - null until the first reply. */
  remaining: number | null;
  /** Changes when a run starts, stops or is reset, so a late reply to an old run is ignored. */
  runId: number;
  controller: AbortController | null;
  setOpen: (open: boolean) => void;
  setDraft: (draft: string) => void;
  /** Ends the current run, giving the user their text back. */
  stop: (error?: string) => void;
  newChat: () => void;
  reset: () => void;
}

const EMPTY_CHAT = {
  turns: [] as AgentTurn[],
  status: "idle" as const,
  error: null,
  draft: "",
  controller: null,
};

/** The Agent chat. In memory only: signing out, impersonating or reloading clears it. */
export const useAgentStore = create<AgentState>((set, get) => {
  function clear(extra: Partial<AgentState>) {
    get().controller?.abort();
    set({ ...EMPTY_CHAT, runId: get().runId + 1, ...extra });
  }

  return {
    ...EMPTY_CHAT,
    open: false,
    remaining: null,
    runId: 0,
    setOpen: (open) => set({ open }),
    setDraft: (draft) => set({ draft }),
    stop: (error) => {
      const { status, controller, turns, draft, runId } = get();
      if (status !== "running") {
        return;
      }
      controller?.abort();
      const last = turns[turns.length - 1];
      set({
        turns: [...turns.slice(0, -1), { ...last, failed: true }],
        status: "idle",
        error: error ?? null,
        draft: draft || last.text,
        controller: null,
        runId: runId + 1,
      });
    },
    newChat: () => clear({}),
    reset: () => clear({ open: false, remaining: null }),
  };
});
