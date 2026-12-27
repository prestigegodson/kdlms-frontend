import { beforeEach, describe, expect, it, vi } from "vitest";
import { type AgentReply, continueTurn, startTurn } from "@/api/agent";
import { ApiError } from "@/api/client";
import {
  type AgentTool,
  cancelCard,
  type ChangeTool,
  confirmCard,
  type RunTool,
  type SaveResult,
  sendMessage,
} from "@/features/agent/runAgent";
import { ToolError } from "@/features/agent/toolArgs";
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

const echo: RunTool = {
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

describe("changes", () => {
  let price: string;
  const save = vi.fn<(text: string) => Promise<SaveResult>>();
  const change: ChangeTool = {
    name: "change",
    description: "Change",
    parameters: { type: "object" },
    propose: async () => ({
      title: "Change price",
      rows: [{ label: "Price", before: price, after: "90" }],
      notes: [],
      confirmLabel: "Confirm",
      save,
    }),
  };
  const card = () => chat().turns[0].cards[0];
  const results = (call = 0) =>
    next.mock.calls[call][1].messages.filter((m) => m.role === "TOOL").map((m) => m.text);

  /** Sends a message whose reply asks for these changes, and waits for the first card. */
  async function open(calls = 1) {
    const run = { done: Promise.resolve() };
    start.mockResolvedValueOnce(
      reply(
        "",
        Array.from({ length: calls }, (): [string, string] => ["change", "{}"]),
      ),
    );
    run.done = sendMessage("Change it", [change]);
    await vi.waitFor(() => expect(chat().status).toBe("confirming"));
    return run;
  }

  beforeEach(() => {
    vi.resetAllMocks();
    chat().reset();
    price = "100";
    save.mockResolvedValue({ message: "Price set.", forModel: "fee_id: 1" });
    next.mockResolvedValue(reply("Done"));
  });

  it("writes nothing until Confirm, and saves once however often it is tapped", async () => {
    const run = await open();
    expect(save).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();

    void confirmCard();
    void confirmCard();
    await run.done;

    expect(save).toHaveBeenCalledTimes(1);
    expect(card()).toMatchObject({ status: "saved", message: "Price set." });
    expect(results()).toEqual(["Saved. Price set. fee_id: 1"]);
    expect(chat().status).toBe("idle");
  });

  it("saves nothing on Cancel and tells the model", async () => {
    const run = await open();
    cancelCard();
    await run.done;
    expect(save).not.toHaveBeenCalled();
    expect(card().status).toBe("declined");
    expect(results()[0]).toContain("declined");
  });

  it("treats a new message as declined, and leaves a chat the backend accepts", async () => {
    const run = await open(2);
    start.mockResolvedValueOnce(reply("Hello"));
    await sendMessage("Never mind", [change]);

    expect(save).not.toHaveBeenCalled();
    expect(card().status).toBe("declined");
    const { messages } = start.mock.calls[1][0];
    expect(messages.map((message) => message.role)).toEqual([
      "USER",
      "ASSISTANT",
      "TOOL",
      "TOOL",
      "USER",
    ]);
    await confirmCard();
    expect(save).not.toHaveBeenCalled();
    void run;
  });

  it("shows a new card instead of saving when the record has changed", async () => {
    const run = await open();
    price = "120";
    await confirmCard();
    expect(save).not.toHaveBeenCalled();
    expect(card()).toMatchObject({ status: "pending", rows: [{ before: "120" }] });
    expect(card().message).toContain("changed since you asked");

    await confirmCard();
    await run.done;
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("shows one card at a time", async () => {
    const run = await open(2);
    expect(chat().turns[0].cards).toHaveLength(1);
    await confirmCard();
    await vi.waitFor(() => expect(chat().turns[0].cards).toHaveLength(2));
    cancelCard();
    await run.done;
    expect(save).toHaveBeenCalledTimes(1);
  });

  it.each([
    [new ApiError(422, "Not allowed."), "failed", "Error: not saved. Not allowed."],
    [new ToolError("No room."), "failed", "Error: not saved. No room."],
    [new ApiError(502, "Bad gateway"), "unknown", "may or may not have been saved"],
    [new TypeError("Failed to fetch"), "unknown", "may or may not have been saved"],
  ])("tells a refusal from an unknown outcome: %s", async (error, status, told) => {
    save.mockRejectedValue(error);
    const run = await open();
    await confirmCard();
    await run.done;
    expect(card().status).toBe(status);
    expect(results()[0]).toContain(told);
  });

  it("keeps a saved change and doesn't offer the text again when the next reply fails", async () => {
    next.mockReset();
    next.mockRejectedValue(new ApiError(404, "Turn not found."));
    const run = await open(1);
    await confirmCard();
    await run.done;

    expect(chat()).toMatchObject({ status: "idle", draft: "", error: "Turn not found." });
    expect(chat().turns[0].failed).toBe(false);
    start.mockResolvedValueOnce(reply("Hi"));
    await sendMessage("Next", [change]);
    expect(JSON.stringify(start.mock.calls[1][0].messages)).toContain("Saved. Price set.");
  });

  it("keeps a temporary password out of the chat, and can't be cleared mid-save", async () => {
    let finish: (value: SaveResult) => void = () => undefined;
    save.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const run = await open();
    const confirming = confirmCard();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    chat().newChat();
    await sendMessage("Hurry", [change]);
    expect(chat().turns).toHaveLength(1);

    finish({ message: "Added.", credentials: { email: "a@b.c", temporaryPassword: "s3cret" } });
    await confirming;
    await run.done;
    expect(card().credentials?.temporaryPassword).toBe("s3cret");
    expect(JSON.stringify(next.mock.calls)).not.toContain("s3cret");
  });

  it("drops the result when the user signs out mid-save", async () => {
    let finish: (value: SaveResult) => void = () => undefined;
    save.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await open();
    const confirming = confirmCard();
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    chat().reset();
    finish({ message: "Added.", credentials: { email: "a@b.c", temporaryPassword: "s3cret" } });
    await confirming;
    expect(chat()).toMatchObject({ status: "idle", turns: [], mode: "guide" });
  });
});
