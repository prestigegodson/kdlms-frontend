import { beforeEach, describe, expect, it, vi } from "vitest";
import { type AgentReply, continueTurn, startTurn } from "@/api/agent";
import { ApiError } from "@/api/client";
import { type AgentTool, sendMessage } from "@/features/agent/runAgent";
import { useAgentStore } from "@/stores/agentStore";

vi.mock("@/api/agent", () => ({ startTurn: vi.fn(), continueTurn: vi.fn() }));

const start = vi.mocked(startTurn);
const next = vi.mocked(continueTurn);

function reply(text: string, calls: [name: string, args: string][] = []): AgentReply {
  return {
    turnId: "turn-1",
    text,
    messagesRemaining: 9,
    toolCalls: calls.map(([name, args], index) => ({
      id: `${name}-${index}`,
      name,
      arguments: args,
    })),
  };
}

const echo: AgentTool = {
  name: "echo",
  description: "Echo",
  parameters: { type: "object" },
  run: ({ value }) => `got ${String(value)}`,
};

const chat = () => useAgentStore.getState();

describe("sendMessage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    chat().reset();
  });

  it("runs the tools the model asks for and sends their results back until it answers", async () => {
    start.mockResolvedValue(
      reply("", [
        ["echo", '{"value":"a"}'],
        ["echo", '{"value":"b"}'],
      ]),
    );
    next.mockResolvedValue(reply("Done"));

    await sendMessage("Hi", [echo]);

    expect(start.mock.calls[0][0].tools).toEqual([
      { name: "echo", description: "Echo", parameters: { type: "object" } },
    ]);
    const [turnId, request] = next.mock.calls[0];
    expect(turnId).toBe("turn-1");
    expect(request.messages.map(({ role, text, toolCallId }) => [role, text, toolCallId])).toEqual([
      ["USER", "Hi", undefined],
      ["ASSISTANT", "", undefined],
      ["TOOL", "got a", "echo-0"],
      ["TOOL", "got b", "echo-1"],
    ]);
    expect(chat()).toMatchObject({ status: "idle", error: null, remaining: 9 });
    expect(chat().turns[0].messages[4].text).toBe("Done");
  });

  it("tells the model about an unknown tool, bad arguments and a tool that throws", async () => {
    const broken: AgentTool = {
      ...echo,
      name: "broken",
      run: () => {
        throw new Error("secret detail");
      },
    };
    start.mockResolvedValue(
      reply("", [
        ["nope", "{}"],
        ["echo", "not json"],
        ["broken", "{}"],
      ]),
    );
    next.mockResolvedValue(reply("Sorry"));

    await sendMessage("Hi", [echo, broken]);

    const results = next.mock.calls[0][1].messages.filter((message) => message.role === "TOOL");
    expect(results.map((message) => message.text)).toEqual([
      "Error: there is no such tool.",
      "Error: the tool failed.",
      "Error: the tool failed.",
    ]);
    expect(chat().error).toBeNull();
  });

  it("shows a failure, gives the text back and leaves the failed turn out of the next request", async () => {
    start.mockResolvedValueOnce(reply("", [["echo", "{}"]]));
    next.mockRejectedValueOnce(new ApiError(422, "All 10 Agent messages for June have been used."));
    await sendMessage("First", [echo]);

    expect(chat()).toMatchObject({
      status: "idle",
      draft: "First",
      error: "All 10 Agent messages for June have been used.",
    });
    expect(chat().turns[0].failed).toBe(true);

    start.mockResolvedValueOnce(reply("Hello"));
    await sendMessage("Second", [echo]);
    expect(start.mock.calls[1][0].messages).toEqual([{ role: "USER", text: "Second" }]);
    expect(chat().error).toBeNull();
  });

  it.each(["stop", "reset", "newChat"] as const)(
    "ignores a late reply after %s",
    async (action) => {
      let answer: (value: AgentReply) => void = () => undefined;
      start.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const run = sendMessage("Hi", []);
      const signal = start.mock.calls[0][1];
      chat()[action]();
      answer(reply("Too late"));
      await run;

      expect(signal?.aborted).toBe(true);
      expect(chat().status).toBe("idle");
      expect(chat().remaining).toBeNull();
      expect(JSON.stringify(chat().turns)).not.toContain("Too late");
      expect(chat().draft).toBe(action === "stop" ? "Hi" : "");
    },
  );

  it("runs no more tools once stopped", async () => {
    const second = vi.fn(() => "ran");
    const stopper: AgentTool = {
      ...echo,
      name: "stopper",
      run: () => {
        chat().stop();
        return "stopped";
      },
    };
    start.mockResolvedValue(
      reply("", [
        ["stopper", "{}"],
        ["second", "{}"],
      ]),
    );
    await sendMessage("Hi", [stopper, { ...echo, name: "second", run: second }]);
    expect(second).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("drops the oldest whole turns when the chat gets too long", async () => {
    const big: AgentTool = { ...echo, run: () => "x".repeat(20_000) };
    start.mockResolvedValue(reply("", [["echo", "{}"]]));
    next.mockResolvedValue(reply("ok"));
    for (let i = 0; i < 12; i++) {
      await sendMessage(`Question ${i}`, [big]);
    }

    const { messages } = next.mock.calls[11][1];
    const size = messages.reduce((total, message) => total + message.text.length, 0);
    expect(size).toBeLessThanOrEqual(60_000);
    expect(messages[0].role).toBe("USER");
    expect(messages[0].text).not.toBe("Question 0");
    const asked = messages.flatMap((message) => message.toolCalls ?? []).length;
    expect(messages.filter((message) => message.role === "TOOL")).toHaveLength(asked);
  });

  it("never leaves an empty answer", async () => {
    start.mockResolvedValue(reply(" "));
    await sendMessage("Hi", []);
    expect(chat().turns[0].messages[1].text).toContain("couldn't answer");
  });
});
