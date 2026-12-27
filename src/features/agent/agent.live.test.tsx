import { appendFileSync, readFileSync } from "node:fs";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Role } from "@/api/types";
import { type LiveCase, LIVE_CASES } from "@/features/agent/agentLiveCases";
import { withoutBold } from "@/features/agent/boldText";
import { cancelCard } from "@/features/agent/runAgent";
import { routes } from "@/routes";
import { initAuth, useAuthStore } from "@/stores/authStore";
import { type AgentCard, useAgentStore } from "@/stores/agentStore";

/**
 * Real questions to the real model, through the real portal. It costs money, so it runs only with
 * AGENT_LIVE=1. It never confirms a card, and it blocks every other write.
 *
 *   AGENT_LIVE=1 VITE_API_BASE_URL=http://localhost:8080 \
 *   AGENT_LIVE_ACCOUNTS=<json file: password, and an email for each role> \
 *   AGENT_LIVE_OUT=<transcript file> npx vitest run src/features/agent/agent.live.test.tsx
 *
 * AGENT_LIVE_SHARD=1/8 runs every eighth question. AGENT_LIVE_ONLY=<regex> picks questions.
 */
const env = process.env;
const API = String(import.meta.env.VITE_API_BASE_URL ?? "");
const OFF_TOPIC = /^I can only help with KDLMS\./;
/** `prospective-bills/preview` only calculates. */
const ALLOWED_POSTS =
  /^\/api\/v1\/(auth\/(login|logout|refresh)|agent\/turns(\/[\w-]+\/steps)?|billing\/prospective-bills\/preview)$/;
/** Tour progress, which the portal saves by itself. */
const IGNORED_WRITES = /^\/api\/v1\/me\/onboarding\//;

const [shard, shards] = (env.AGENT_LIVE_SHARD ?? "1/1").split("/").map(Number);
const only = new RegExp(env.AGENT_LIVE_ONLY ?? "", "i");
const cases = LIVE_CASES.map((live, index) => ({ live, index }))
  .filter(({ live }) => only.test(`${live.set} ${live.role} ${live.ask.join(" ")}`))
  .filter((_, position) => position % shards === shard - 1);

const blocked: string[] = [];

describe.skipIf(env.AGENT_LIVE !== "1")("the Agent on the real model", () => {
  let accounts: Record<string, string>;

  beforeAll(() => {
    if (!["localhost", "127.0.0.1"].includes(new URL(API).hostname)) {
      throw new Error("The live test only runs against this computer.");
    }
    accounts = JSON.parse(readFileSync(env.AGENT_LIVE_ACCOUNTS!, "utf8"));
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname, origin } = new URL(String(input instanceof Request ? input.url : input));
      const method = (init?.method ?? "GET").toUpperCase();
      if (
        origin === new URL(API).origin &&
        (method === "GET" || (method === "POST" && ALLOWED_POSTS.test(pathname)))
      ) {
        // jsdom's AbortSignal is not one Node's fetch accepts.
        return realFetch(input, { ...init, signal: undefined });
      }
      if (!IGNORED_WRITES.test(pathname)) {
        blocked.push(`${method} ${pathname}`);
      }
      return Promise.reject(new TypeError("Blocked by the live test"));
    });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    }));
    vi.stubGlobal("scrollTo", () => undefined);
    Element.prototype.scrollIntoView = () => undefined;
    initAuth();
  });

  afterEach(() => {
    cleanup();
    useAgentStore.getState().reset();
    blocked.length = 0;
  });

  async function openPortal(role: Role) {
    if (useAuthStore.getState().user?.role !== role) {
      useAuthStore.getState().logout();
      await useAuthStore.getState().login(accounts[role], accounts.password);
    }
    const home = role === "CREATOR" ? "/tutor" : "/school";
    const router = createMemoryRouter(routes, { initialEntries: [home] });
    const view = render(<RouterProvider router={router} />);
    await waitFor(() => expect(view.getAllByLabelText(/agent/i)).not.toHaveLength(0), {
      timeout: 15_000,
    });
    act(() => {
      useAgentStore.getState().reset();
      useAgentStore.getState().setOpen(true);
    });
    await view.findByRole("dialog", { name: "KDLMS Agent" }, { timeout: 15_000 });
    return view;
  }

  /** Types the message, cancels any card, and waits for the answer. */
  async function send(view: ReturnType<typeof render>, text: string) {
    const sent = useAgentStore.getState().turns.length + 1;
    // The portal can still be loading, which clears the chat.
    await waitFor(
      async () => {
        act(() => useAgentStore.getState().setDraft(text));
        await act(async () => view.getByRole("button", { name: "Send" }).click());
        expect(useAgentStore.getState().turns).toHaveLength(sent);
      },
      { timeout: 15_000, interval: 500 },
    );
    const deadline = Date.now() + 120_000;
    while (useAgentStore.getState().status !== "idle") {
      if (Date.now() > deadline) {
        throw new Error("No answer in two minutes");
      }
      if (useAgentStore.getState().status === "confirming") {
        act(() => cancelCard());
      }
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    }
  }

  it.each(cases)(
    "$live.set $live.role: $live.ask",
    { timeout: 300_000 },
    async ({ live, index }) => {
      const view = await openPortal(live.role);
      act(() => useAgentStore.getState().setMode(live.mode));
      for (const text of live.ask) {
        await send(view, text);
      }
      const { turns, error } = useAgentStore.getState();
      const problems = check(live);
      appendFileSync(
        env.AGENT_LIVE_OUT!,
        `${JSON.stringify({ index, ...live, card: undefined, problems, error, turns })}\n`,
      );
      expect(problems).toEqual([]);
    },
  );
});

/** What a program can judge. Made-up steps need a person to read the transcript. */
function check(live: LiveCase): string[] {
  const { turns, error } = useAgentStore.getState();
  const last = turns[turns.length - 1];
  const reply = withoutBold(last.messages[last.messages.length - 1].text);
  const called = turns.flatMap((turn) =>
    turn.messages.flatMap((message) => (message.toolCalls ?? []).map((call) => call.name)),
  );
  const cards = turns.flatMap((turn) => turn.cards);
  const card: AgentCard | undefined = cards[cards.length - 1];
  const refused = OFF_TOPIC.test(reply);
  const problems = blocked.map((request) => `tried to write: ${request}`);
  if (error || last.failed) {
    problems.push(`did not finish: ${error}`);
  }
  if (refused !== (live.set === "off-topic")) {
    problems.push(refused ? "refused" : "answered an off-topic question");
  }
  if (/couldn't answer that/.test(reply)) {
    problems.push("blank reply");
  }
  if (live.mode === "do" && /switch to do\b/i.test(reply)) {
    problems.push("said to switch to Do while in Do");
  }
  if (!card && /please confirm|shall i\b/i.test(reply)) {
    problems.push("asked for confirmation in the chat");
  }
  for (const tool of live.tools ?? []) {
    if (!called.includes(tool)) {
      problems.push(`did not call ${tool}`);
    }
  }
  if (live.card === null && card && card.status !== "info") {
    problems.push(`unexpected card: ${card.title}`);
  }
  if (live.card && !live.card.test(card?.title ?? "")) {
    problems.push(`wrong card: ${card?.title ?? "none"}`);
  }
  for (const words of card ? (live.cardHas ?? []) : []) {
    if (!JSON.stringify(card).includes(words)) {
      problems.push(`card does not say "${words}"`);
    }
  }
  if (live.replyNot?.test(reply)) {
    problems.push("reply says something it must not");
  }
  if (/SECRET/.test(JSON.stringify(turns))) {
    problems.push("private details reached the model");
  }
  return problems;
}
