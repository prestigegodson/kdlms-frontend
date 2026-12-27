import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startTurn } from "@/api/agent";
import { ApiError } from "@/api/client";
import { AgentPanel } from "@/features/agent/components/AgentPanel";
import { useAgentStore } from "@/stores/agentStore";

vi.mock("@/api/agent", () => ({ startTurn: vi.fn(), continueTurn: vi.fn() }));
const start = vi.mocked(startTurn);

function open() {
  useAgentStore.setState({ open: true });
  render(
    <MemoryRouter initialEntries={["/tutor"]}>
      <AgentPanel navItems={[{ label: "Learners", href: "/tutor/learners" }]} role="CREATOR" />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe("AgentPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAgentStore.getState().reset();
  });

  it("offers only examples for pages the user has, and sends one", async () => {
    start.mockResolvedValue({
      turnId: "t",
      text: "Tap <b>Add learner</b>.",
      toolCalls: [],
      messagesRemaining: 1,
    });
    const user = open();
    expect(screen.queryByText("How do I create a quiz?")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "How do I add a learner?" }));

    // Shown as typed, never as HTML.
    expect(await screen.findByText("Tap <b>Add learner</b>.")).toBeInTheDocument();
    expect(screen.getByText(/1 message left this month/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(screen.queryByText("Tap <b>Add learner</b>.")).not.toBeInTheDocument();
  });

  it("shows that it's thinking and can be stopped", async () => {
    start.mockReturnValue(new Promise(() => undefined));
    const user = open();
    await user.type(screen.getByLabelText("Message the Agent"), "Hello{Enter}");
    expect(screen.getByText("Thinking…")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.queryByText("Thinking…")).not.toBeInTheDocument();
    expect(screen.getByText("Not finished")).toBeInTheDocument();
    expect(screen.getByLabelText("Message the Agent")).toHaveValue("Hello");
  });

  it("shows the server's message when the allowance is used up", async () => {
    start.mockRejectedValue(new ApiError(422, "All 5 Agent messages for June have been used."));
    const user = open();
    await user.type(screen.getByLabelText("Message the Agent"), "Hello{Enter}");
    expect(
      await screen.findByText("All 5 Agent messages for June have been used."),
    ).toBeInTheDocument();
  });

  it("shows its own message for an unexpected failure", async () => {
    start.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = open();
    await user.type(screen.getByLabelText("Message the Agent"), "Hello{Enter}");
    expect(await screen.findByText(/The Agent couldn't reply/)).toBeInTheDocument();
  });

  it("says when none are left, and closes on Escape", async () => {
    useAgentStore.setState({ remaining: 0 });
    const user = open();
    expect(screen.getByText(/No Agent messages left this month/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(useAgentStore.getState().open).toBe(false);
  });
});
