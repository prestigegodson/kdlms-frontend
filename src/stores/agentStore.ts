import { create } from "zustand";
import type { AgentMessage } from "@/api/agent";

export interface CardRow {
  label: string;
  before?: string;
  after: string;
}

/** What a card says. Built from API data, never from the model's words. */
export interface CardContent {
  title: string;
  rows: CardRow[];
  notes: string[];
  link?: { label: string; path: string };
}

/**
 * A change waiting for the user, or its outcome. `unknown` means the request failed part-way, so it
 * may have been saved. `info` only shows something, with nothing to confirm.
 */
export interface AgentCard extends CardContent {
  status: "pending" | "saving" | "saved" | "declined" | "failed" | "unknown" | "info";
  /** How many of the turn's messages came before it. */
  position: number;
  confirmLabel?: string;
  /** Text the user can edit before confirming, such as a message to parents. */
  text?: string;
  message?: string;
  /** Shown here only. Never sent to the model. */
  credentials?:
    | { email: string; temporaryPassword: string }
    | { learnerName: string; loginId: string; temporaryPassword: string };
}

/** One message from the user and everything the Agent did to answer it. */
export interface AgentTurn {
  text: string;
  messages: AgentMessage[];
  cards: AgentCard[];
  /** Stopped or failed. Still shown, but never sent again: its tool calls may have no results. */
  failed: boolean;
}

/** Guide explains and opens screens. Do can also look records up and propose changes. */
export type AgentMode = "guide" | "do";

interface AgentState {
  open: boolean;
  turns: AgentTurn[];
  /** `confirming` waits for the user's answer to a card. `saving` is a write that can't be recalled. */
  status: "idle" | "running" | "confirming" | "saving";
  error: string | null;
  /** What's typed in the message box. */
  draft: string;
  /** The open card's editable text. */
  cardText: string;
  mode: AgentMode;
  /** Messages left this month - null until the first reply. */
  remaining: number | null;
  /** Changes when a run starts, stops or is reset, so a late reply to an old run is ignored. */
  runId: number;
  controller: AbortController | null;
  setOpen: (open: boolean) => void;
  setDraft: (draft: string) => void;
  setCardText: (cardText: string) => void;
  setMode: (mode: AgentMode) => void;
  /** Ends the current run, giving the user their text back unless it has already changed something. */
  stop: (error?: string) => void;
  newChat: () => void;
  reset: () => void;
}

const EMPTY_CHAT = {
  turns: [] as AgentTurn[],
  status: "idle" as const,
  error: null,
  draft: "",
  cardText: "",
  controller: null,
};

/** Gives every tool call a result, as the backend requires, when a turn ends early. */
export function closeToolCalls(messages: AgentMessage[], result: string): AgentMessage[] {
  const answered = new Set(messages.map((message) => message.toolCallId));
  const open = messages
    .flatMap((message) => message.toolCalls ?? [])
    .filter((call) => !answered.has(call.id));
  return [
    ...messages,
    ...open.map((call) => ({ role: "TOOL" as const, text: result, toolCallId: call.id })),
  ];
}

/** The Agent chat. In memory only: signing out, impersonating or reloading clears it. */
export const useAgentStore = create<AgentState>((set, get) => {
  function clear(extra: Partial<AgentState>) {
    get().controller?.abort();
    set({ ...EMPTY_CHAT, runId: get().runId + 1, ...extra });
  }

  return {
    ...EMPTY_CHAT,
    open: false,
    mode: "guide",
    remaining: null,
    runId: 0,
    setOpen: (open) => set({ open }),
    setDraft: (draft) => set({ draft }),
    setCardText: (cardText) => set({ cardText }),
    setMode: (mode) => set({ mode }),
    stop: (error) => {
      const { status, controller, turns, draft, runId } = get();
      if (status !== "running") {
        return;
      }
      controller?.abort();
      const last = turns[turns.length - 1];
      // Offering the text again would invite the user to make the same change twice, and the model
      // must still know about it, so such a turn is kept.
      const changed = last.cards.some(({ status: s }) => s === "saved" || s === "unknown");
      const ended = changed
        ? { ...last, messages: closeToolCalls(last.messages, "Not run: the user stopped here.") }
        : { ...last, failed: true };
      set({
        turns: [...turns.slice(0, -1), ended],
        status: "idle",
        error: error ?? null,
        draft: changed ? draft : draft || last.text,
        controller: null,
        runId: runId + 1,
      });
    },
    newChat: () => {
      // The result of a save, which may include a one-time password, still has to be shown.
      if (get().status !== "saving") {
        clear({});
      }
    },
    reset: () => clear({ open: false, mode: "guide", remaining: null }),
  };
});
