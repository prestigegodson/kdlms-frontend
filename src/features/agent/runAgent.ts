import {
  type AgentMessage,
  type AgentReply,
  type AgentToolCall,
  type AgentToolSpec,
  continueTurn,
  startTurn,
} from "@/api/agent";
import { ApiError, getErrorMessage } from "@/api/client";
import { type Args, ToolError } from "@/features/agent/toolArgs";
import {
  type AgentCard,
  type CardContent,
  closeToolCalls,
  useAgentStore,
} from "@/stores/agentStore";

export interface SaveResult {
  /** Shown on the card and told to the model. */
  message: string;
  /** Extra detail for the model only, such as a new record's id. */
  forModel?: string;
  /** Shown on the card only. */
  credentials?: AgentCard["credentials"];
}

/** A change that has been worked out but not made. */
export interface Proposal extends CardContent {
  confirmLabel: string;
  /** Text the user may edit first. `save` gets their version. */
  text?: string;
  save: (text: string) => Promise<SaveResult>;
}

/** Look-ups and navigation. The result is text for the model, not for the user. */
export interface RunTool extends AgentToolSpec {
  run: (args: Args) => ToolResult | Promise<ToolResult>;
}

type ToolResult = string | { result: string; card: CardContent };

/** A change. It only reads: the write is in `save`, which runs when the user taps Confirm. */
export interface ChangeTool extends AgentToolSpec {
  propose: (args: Args) => Promise<Proposal>;
}

/** A tool the browser runs for the model. */
export type AgentTool = RunTool | ChangeTool;

/** Backend limits (AgentConversation, AgentController), with a little room to spare. */
const MAX_MESSAGES = 60;
const MAX_CHARACTERS = 58_000;
const MAX_RESULT_CHARACTERS = 8_000;

const DECLINED = "The user declined this. Nothing was saved.";
const UNKNOWN_OUTCOME =
  "This may or may not have been saved. Check the record before trying again.";

/** The change on the open card. */
let pending: {
  runId: number;
  propose: () => Promise<Proposal>;
  shown: Proposal;
  answer: (result: string) => void;
} | null = null;

const NO_ANSWER = "Sorry, I couldn't answer that. Please try asking another way.";

/** Sends the user's message, running the tools the model asks for until it has answered. */
export async function sendMessage(text: string, tools: AgentTool[]): Promise<void> {
  const { status } = useAgentStore.getState();
  if (status === "running" || status === "saving" || !text.trim()) {
    return;
  }
  if (status === "confirming") {
    declineOpenCard();
  }
  const state = useAgentStore.getState();
  const runId = state.runId + 1;
  // Chrome 64 has no AbortController. There, Stop only ignores the late reply.
  const controller = typeof AbortController === "undefined" ? null : new AbortController();
  useAgentStore.setState({
    runId,
    controller,
    status: "running",
    error: null,
    draft: "",
    turns: [...state.turns, { text, messages: [{ role: "USER", text }], cards: [], failed: false }],
  });
  const stale = () => useAgentStore.getState().runId !== runId;
  const specs = tools.map(({ name, description, parameters }) => ({
    name,
    description,
    parameters,
  }));

  try {
    let turnId: string | null = null;
    for (;;) {
      const request = { messages: messagesToSend(specs), tools: specs };
      const reply: AgentReply =
        turnId === null
          ? await startTurn(request, controller?.signal)
          : await continueTurn(turnId, request, controller?.signal);
      if (stale()) {
        return;
      }
      turnId = reply.turnId;
      const finished = reply.toolCalls.length === 0;
      useAgentStore.setState({ remaining: reply.messagesRemaining });
      append({
        role: "ASSISTANT",
        text: finished && !reply.text.trim() ? NO_ANSWER : reply.text,
        toolCalls: reply.toolCalls,
      });
      if (finished) {
        useAgentStore.setState({ status: "idle", controller: null });
        return;
      }
      for (const call of reply.toolCalls) {
        const result = await runTool(call, tools, runId);
        if (stale()) {
          return;
        }
        append({ role: "TOOL", text: result.slice(0, MAX_RESULT_CHARACTERS), toolCallId: call.id });
      }
    }
  } catch (error) {
    if (!stale()) {
      useAgentStore
        .getState()
        .stop(
          getErrorMessage(error, "The Agent couldn't reply. Check your connection and try again."),
        );
    }
  }
}

function append(message: AgentMessage): void {
  useAgentStore.setState(({ turns }) => {
    const last = turns[turns.length - 1];
    return { turns: [...turns.slice(0, -1), { ...last, messages: [...last.messages, message] }] };
  });
}

/** A failure is told to the model, which can then try something else or explain. */
async function runTool(call: AgentToolCall, tools: AgentTool[], runId: number): Promise<string> {
  const tool = tools.find((candidate) => candidate.name === call.name);
  if (!tool) {
    return "Error: there is no such tool.";
  }
  try {
    const args = JSON.parse(call.arguments) as Args;
    if ("propose" in tool) {
      const shown = await tool.propose(args);
      return useAgentStore.getState().runId === runId
        ? await askToConfirm(runId, shown, () => tool.propose(args))
        : "";
    }
    const result = await tool.run(args);
    if (typeof result === "string") {
      return result;
    }
    if (useAgentStore.getState().runId === runId) {
      addCard({ ...contentOf(result.card), status: "info" });
    }
    return result.result;
  } catch (error) {
    return `Error: ${refusal(error) ?? "the tool failed."}`;
  }
}

/** Shows the card and waits for the user, however long they take. */
function askToConfirm(
  runId: number,
  shown: Proposal,
  propose: () => Promise<Proposal>,
): Promise<string> {
  addCard({
    ...contentOf(shown),
    confirmLabel: shown.confirmLabel,
    text: shown.text,
    status: "pending",
  });
  useAgentStore.setState({ status: "confirming", cardText: shown.text ?? "" });
  return new Promise((answer) => {
    pending = { runId, propose, shown, answer };
  });
}

/**
 * The user tapped Confirm. The change is worked out again first: if the card would now differ, the
 * new one is shown instead of saving, and otherwise the save starts from what is stored now.
 */
export async function confirmCard(): Promise<void> {
  const change = pending;
  const { status, runId, cardText } = useAgentStore.getState();
  if (!change || status !== "confirming" || runId !== change.runId) {
    return;
  }
  const stale = () => useAgentStore.getState().runId !== change.runId;
  useAgentStore.setState({ status: "saving" });
  updateCard({ status: "saving", message: undefined });

  let fresh: Proposal;
  try {
    fresh = await change.propose();
  } catch (error) {
    if (stale()) {
      return;
    }
    const reason = refusal(error);
    if (reason) {
      finishCard(change, { status: "failed", message: reason }, `Error: not saved. ${reason}`);
    } else {
      reopenCard("Couldn't check this change. Nothing was saved. Please try again.");
    }
    return;
  }
  if (stale()) {
    return;
  }
  if (JSON.stringify(contentOf(fresh)) !== JSON.stringify(contentOf(change.shown))) {
    change.shown = fresh;
    updateCard(contentOf(fresh));
    reopenCard("This changed since you asked. Please check it again.");
    return;
  }

  try {
    const saved = await fresh.save(cardText.trim());
    if (!stale()) {
      finishCard(
        change,
        {
          status: "saved",
          message: saved.message,
          credentials: saved.credentials,
          text: fresh.text === undefined ? undefined : cardText.trim(),
        },
        [`Saved. ${saved.message}`, saved.forModel].filter(Boolean).join(" "),
      );
    }
  } catch (error) {
    if (stale()) {
      return;
    }
    const reason = refusal(error);
    finishCard(
      change,
      reason
        ? { status: "failed", message: reason }
        : { status: "unknown", message: UNKNOWN_OUTCOME },
      reason ? `Error: not saved. ${reason}` : `Error: ${UNKNOWN_OUTCOME}`,
    );
  }
}

export function cancelCard(): void {
  const change = pending;
  const { status, runId } = useAgentStore.getState();
  if (change && status === "confirming" && runId === change.runId) {
    finishCard(change, { status: "declined" }, DECLINED);
  }
}

/** The user typed something else instead of answering. Ends that turn, leaving the chat valid to send. */
function declineOpenCard(): void {
  pending = null;
  updateCard({ status: "declined" });
  useAgentStore.setState(({ turns }) => {
    const last = turns[turns.length - 1];
    return {
      turns: [
        ...turns.slice(0, -1),
        { ...last, messages: closeToolCalls(last.messages, DECLINED) },
      ],
    };
  });
}

function finishCard(
  change: NonNullable<typeof pending>,
  outcome: Partial<AgentCard>,
  result: string,
): void {
  pending = null;
  updateCard(outcome);
  useAgentStore.setState({ status: "running" });
  change.answer(result);
}

function reopenCard(message: string): void {
  updateCard({ status: "pending", message });
  useAgentStore.setState({ status: "confirming" });
}

/** Why a request was turned down, or null when it failed in a way that says nothing about the outcome. */
function refusal(error: unknown): string | null {
  if (error instanceof ToolError) {
    return error.message;
  }
  return error instanceof ApiError && error.status >= 400 && error.status < 500
    ? getErrorMessage(error, "KDLMS refused this request.")
    : null;
}

function contentOf({ title, rows, notes, link }: CardContent): CardContent {
  return { title, rows, notes, link };
}

function addCard(card: Omit<AgentCard, "position">): void {
  useAgentStore.setState(({ turns }) => {
    const last = turns[turns.length - 1];
    const cards = [...last.cards, { ...card, position: last.messages.length }];
    return { turns: [...turns.slice(0, -1), { ...last, cards }] };
  });
}

/** Only the newest card can be open. */
function updateCard(change: Partial<AgentCard>): void {
  useAgentStore.setState(({ turns }) => {
    const last = turns[turns.length - 1];
    const card = last.cards[last.cards.length - 1];
    const cards = [...last.cards.slice(0, -1), { ...card, ...change }];
    return { turns: [...turns.slice(0, -1), { ...last, cards }] };
  });
}

/** The chat, without failed turns, dropping the oldest whole turns until it fits the backend's limits. */
function messagesToSend(tools: AgentToolSpec[]): AgentMessage[] {
  const turns = useAgentStore.getState().turns.filter((turn) => !turn.failed);
  const toolSize = JSON.stringify(tools).length;
  while (turns.length > 1) {
    const messages = turns.flatMap((turn) => turn.messages);
    if (messages.length <= MAX_MESSAGES && toolSize + sizeOf(messages) <= MAX_CHARACTERS) {
      break;
    }
    turns.shift();
  }
  return turns.flatMap((turn) => turn.messages);
}

function sizeOf(messages: AgentMessage[]): number {
  return messages.reduce(
    (total, message) =>
      total +
      message.text.length +
      (message.toolCalls ?? []).reduce((sum, call) => sum + call.arguments.length, 0),
    0,
  );
}
