import {
  type AgentMessage,
  type AgentReply,
  type AgentToolCall,
  type AgentToolSpec,
  continueTurn,
  startTurn,
} from "@/api/agent";
import { getErrorMessage } from "@/api/client";
import { useAgentStore } from "@/stores/agentStore";

/** A tool the browser runs for the model. The result is text for the model, not for the user. */
export interface AgentTool extends AgentToolSpec {
  run: (args: Record<string, unknown>) => string | Promise<string>;
}

/** Backend limits (AgentConversation, AgentController), with a little room to spare. */
const MAX_MESSAGES = 60;
const MAX_CHARACTERS = 58_000;
const MAX_RESULT_CHARACTERS = 8_000;

const NO_ANSWER = "Sorry, I couldn't answer that. Please try asking another way.";

/** Sends the user's message, running the tools the model asks for until it has answered. */
export async function sendMessage(text: string, tools: AgentTool[]): Promise<void> {
  const state = useAgentStore.getState();
  if (state.status === "running" || !text.trim()) {
    return;
  }
  const runId = state.runId + 1;
  // Chrome 64 has no AbortController. There, Stop only ignores the late reply.
  const controller = typeof AbortController === "undefined" ? null : new AbortController();
  useAgentStore.setState({
    runId,
    controller,
    status: "running",
    error: null,
    draft: "",
    turns: [...state.turns, { text, messages: [{ role: "USER", text }], failed: false }],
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
        const result = await runTool(call, tools);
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
async function runTool(call: AgentToolCall, tools: AgentTool[]): Promise<string> {
  const tool = tools.find((candidate) => candidate.name === call.name);
  if (!tool) {
    return "Error: there is no such tool.";
  }
  try {
    return await tool.run(JSON.parse(call.arguments) as Record<string, unknown>);
  } catch {
    return "Error: the tool failed.";
  }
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
