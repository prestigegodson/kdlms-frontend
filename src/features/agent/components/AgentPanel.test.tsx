import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTurn } from "@/api/agent";
import { ApiError } from "@/api/client";
import { AgentPanel } from "@/features/agent/components/AgentPanel";
import { type AgentCard, useAgentStore } from "@/stores/agentStore";
import { resetFeatureStore, useFeatureStore } from "@/stores/featureStore";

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
    window.localStorage.clear();
  });

  afterEach(() => vi.restoreAllMocks());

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

  it("gives a tutor Do mode with their own examples", async () => {
    const user = open();
    await user.click(screen.getByRole("button", { name: "Do" }));
    expect(screen.getByRole("button", { name: "Add an extra session" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pupil/ })).not.toBeInTheDocument();
  });

  it("shows a child's login id and password at once, as no email carries them", () => {
    useAgentStore.setState({
      turns: [
        {
          text: "Add",
          messages: [{ role: "USER", text: "Add" }],
          cards: [
            {
              title: "Add learner",
              rows: [],
              notes: [],
              status: "saved",
              position: 1,
              message: "Added.",
              credentials: {
                learnerName: "Tobi Ade",
                loginId: "tobi42",
                temporaryPassword: "pw-1",
              },
            },
          ],
          failed: false,
        },
      ],
    });
    open();
    expect(screen.getByText("tobi42")).toBeInTheDocument();
    expect(screen.getByText("pw-1")).toBeInTheDocument();
  });

  it("opens in Guide, and offers changes only in Do", async () => {
    start.mockResolvedValue({ turnId: "t", text: "ok", toolCalls: [], messagesRemaining: 1 });
    useFeatureStore.setState({ billing: true });
    useAgentStore.setState({ open: true });
    render(
      <MemoryRouter initialEntries={["/school"]}>
        <AgentPanel
          navItems={[{ label: "Pupils", href: "/school/students" }]}
          role="SCHOOL_ADMIN"
        />
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    const sentTools = (call: number) => start.mock.calls[call][0].tools.map((tool) => tool.name);
    expect(screen.getByRole("button", { name: "Guide" })).toHaveAttribute("aria-pressed", "true");
    await user.type(screen.getByLabelText("Message the Agent"), "Hello{Enter}");
    expect(sentTools(0)).not.toContain("adjust_student_fee");

    await user.click(screen.getByRole("button", { name: "New chat" }));
    await user.click(screen.getByRole("button", { name: "Do" }));
    await user.click(screen.getByRole("button", { name: /10% off tuition/ }));
    expect(sentTools(1)).toContain("adjust_student_fee");
    expect(sentTools(1)).toContain("open_screen");
    resetFeatureStore();
  });

  it("starts light, and remembers the dark theme", async () => {
    const user = open();
    expect(screen.getByRole("dialog")).not.toHaveClass("dark");
    await user.click(screen.getByRole("button", { name: "Use dark theme" }));
    expect(screen.getByRole("dialog")).toHaveClass("dark");
    cleanup();
    open();
    expect(screen.getByRole("dialog")).toHaveClass("dark");
    expect(screen.getByRole("button", { name: "Use light theme" })).toBeInTheDocument();
  });

  it("still switches theme when storage is blocked", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    const user = open();
    await user.click(screen.getByRole("button", { name: "Use dark theme" }));
    expect(screen.getByRole("dialog")).toHaveClass("dark");
  });

  it("copies a reply without its bold markers", async () => {
    start.mockResolvedValue({
      turnId: "t",
      text: "Tap **Add**.",
      toolCalls: [],
      messagesRemaining: 1,
    });
    const user = open();
    await user.type(screen.getByLabelText("Message the Agent"), "Hello{Enter}");
    await user.click(await screen.findByRole("button", { name: "Copy reply" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe("Tap Add.");
  });

  it("lets the user edit a message before sending it", async () => {
    const card: AgentCard = {
      title: "Message guardians",
      rows: [{ label: "Classroom", before: "Old", after: "Primary 1A" }],
      notes: ["Guardians may be emailed."],
      status: "pending",
      position: 1,
      confirmLabel: "Send",
      text: "Hello",
    };
    useAgentStore.setState({
      status: "confirming",
      cardText: "Hello",
      turns: [
        {
          text: "Write",
          messages: [{ role: "USER", text: "Write" }],
          cards: [card],
          failed: false,
        },
      ],
    });
    const user = open();
    const box = screen.getByLabelText("Message to send");
    await user.type(box, " all");
    expect(useAgentStore.getState().cardText).toBe("Hello all");
    await user.clear(box);
    const region = within(screen.getByRole("region", { name: "Message guardians" }));
    expect(region.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(region.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("draws maths on a card, and leaves everything else as typed", async () => {
    const card: AgentCard = {
      title: "Draft quiz",
      rows: [
        { label: "1", after: "What is \\(\\frac{1}{2}\\)?" },
        { label: "2", after: "It costs $5 or $6 <b>now</b>" },
      ],
      notes: [],
      status: "info",
      position: 1,
    };
    useAgentStore.setState({
      turns: [
        { text: "Quiz", messages: [{ role: "USER", text: "Quiz" }], cards: [card], failed: false },
      ],
    });
    open();
    const region = screen.getByRole("region", { name: "Draft quiz" });
    await waitFor(() => expect(region.querySelector(".katex")).toBeInTheDocument());
    expect(screen.getByText("It costs $5 or $6 <b>now</b>")).toBeInTheDocument();
  });
});
