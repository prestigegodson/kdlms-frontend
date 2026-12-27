import { apiFetch } from "@/api/client";

/** A tool the model asked for. `arguments` is a JSON object, as text. */
export interface AgentToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** Mirrors backend agent.domain.AgentMessage. `toolCalls` is only for ASSISTANT, `toolCallId` only for TOOL. */
export interface AgentMessage {
  role: "USER" | "ASSISTANT" | "TOOL";
  text: string;
  toolCalls?: AgentToolCall[];
  toolCallId?: string;
}

/** Describes a tool to the model. `parameters` is a JSON schema. */
export interface AgentToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AgentRequest {
  messages: AgentMessage[];
  tools: AgentToolSpec[];
}

export interface AgentReply {
  turnId: string;
  text: string;
  toolCalls: AgentToolCall[];
  messagesRemaining: number;
}

const BASE = "/api/v1/agent/turns";

/** Sends a new user message. Uses one from the monthly allowance. */
export function startTurn(request: AgentRequest, signal?: AbortSignal): Promise<AgentReply> {
  return apiFetch<AgentReply>(BASE, { method: "POST", body: JSON.stringify(request), signal });
}

/** Continues a message with the results of the tools its last reply asked for. */
export function continueTurn(
  turnId: string,
  request: AgentRequest,
  signal?: AbortSignal,
): Promise<AgentReply> {
  return apiFetch<AgentReply>(`${BASE}/${turnId}/steps`, {
    method: "POST",
    body: JSON.stringify(request),
    signal,
  });
}
