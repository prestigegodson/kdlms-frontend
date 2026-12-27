import { Send, Square, X } from "lucide-react";
import { Fragment, type KeyboardEvent, useEffect, useRef } from "react";
import type { Role } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { Textarea } from "@/components/ui/Textarea";
import { AgentCard } from "@/features/agent/components/AgentCard";
import { sendMessage } from "@/features/agent/runAgent";
import { useDoTools } from "@/features/agent/useDoTools";
import { useGuideTools } from "@/features/agent/useGuideTools";
import { BELOW_LG_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import type { NavItem } from "@/layouts/PortalShell";
import { type AgentMode, type AgentTurn, useAgentStore } from "@/stores/agentStore";

const MAX_MESSAGE_LENGTH = 4_000;

const MODES: { value: AgentMode; label: string }[] = [
  { value: "guide", label: "Guide" },
  { value: "do", label: "Do" },
];

/** Offered only when the user has the tool. The first three that apply show. */
const DO_EXAMPLES = [
  { tool: "adjust_student_fee", text: "Give a pupil 10% off tuition this term" },
  { tool: "register_student", text: "Register a new pupil" },
  { tool: "draft_invoice", text: "Preview a bill for a new child" },
  { tool: "message_parents", text: "Write to my class about sports day" },
  { tool: "my_classes", text: "Which classes do I teach?" },
  { tool: "assign_subject_teacher", text: "Assign a teacher to a subject" },
  { tool: "add_session", text: "Add an extra session" },
  { tool: "draft_quiz", text: "Draft a quiz for my class" },
  { tool: "add_learner", text: "Add a learner" },
  { tool: "upcoming_sessions", text: "What sessions do I have this week?" },
];

/** Offered only when the page they're about is in the user's menu. The first three that apply show. */
const EXAMPLES = [
  { href: "/school/billing", text: "How do I give a pupil a discount?" },
  { href: "/school/academics/teachers", text: "How do I add a teacher?" },
  { href: "/school/attendance", text: "How does attendance work?" },
  { href: "/school/assessments", text: "How do scores and results work?" },
  { href: "/school/messages", text: "How do messages to guardians work?" },
  { href: "/tutor/sessions", text: "How do I add an extra session?" },
  { href: "/tutor/learners", text: "How do I add a learner?" },
  { href: "/tutor/quizzes", text: "How do I create a quiz?" },
  { href: "/tutor/classes", text: "How do I set a weekly schedule?" },
];

interface AgentPanelProps {
  navItems: NavItem[];
  role: Role;
}

/**
 * The Agent chat: a panel beside the page from `lg` up, the whole screen below it. The chat lives in
 * agentStore, so closing the panel neither loses it nor stops a reply.
 */
export function AgentPanel({ navItems, role }: AgentPanelProps) {
  const { turns, status, error, draft, remaining, setOpen, setDraft, setMode, stop, newChat } =
    useAgentStore();
  const guideTools = useGuideTools(navItems, role);
  const doTools = useDoTools(role);
  const canDo = doTools.length > 0;
  const doing = useAgentStore((state) => state.mode === "do") && canDo;
  const tools = doing ? [...guideTools, ...doTools] : guideTools;
  const belowLg = useMediaQuery(BELOW_LG_QUERY);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const running = status === "running";
  const saving = status === "saving";

  useEffect(() => {
    const opener = document.activeElement;
    // Focusing the box on a phone would open the keyboard over the examples.
    (window.matchMedia?.(BELOW_LG_QUERY).matches ? panelRef : inputRef).current?.focus();
    return () => {
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView?.(false);
  }, [turns, status, error]);

  function send(text: string) {
    void sendMessage(text.trim(), tools);
    inputRef.current?.focus();
  }

  function handlePanelKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      setOpen(false);
    }
  }

  function handleInputKeyDown(event: KeyboardEvent) {
    // On a phone Enter adds a line. `isComposing` is an input method still choosing a character.
    if (event.key === "Enter" && !event.shiftKey && !belowLg && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft);
    }
  }

  const visible = new Set(navItems.map((item) => item.href));
  const examples = (
    doing
      ? DO_EXAMPLES.filter((example) => doTools.some((tool) => tool.name === example.tool))
      : EXAMPLES.filter((example) => visible.has(example.href))
  ).slice(0, 3);

  return (
    <section
      ref={panelRef}
      role="dialog"
      aria-label="KDLMS Agent"
      tabIndex={-1}
      onKeyDown={handlePanelKeyDown}
      className="fixed inset-0 z-40 flex flex-col bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] outline-none lg:left-auto lg:w-96 lg:border-l lg:border-slate-200"
    >
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-slate-200 px-4">
        <h2 className="flex-1 font-display text-lg font-medium text-slate-900">KDLMS Agent</h2>
        {turns.length > 0 && (
          <Button variant="ghost" size="sm" onClick={newChat} disabled={saving}>
            New chat
          </Button>
        )}
        <button
          type="button"
          aria-label="Close Agent"
          onClick={() => setOpen(false)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-slate-500 hover:bg-slate-100 mobile:h-11 mobile:w-11"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {canDo && (
        <div
          role="group"
          aria-label="Agent mode"
          className="flex shrink-0 gap-1 border-b border-slate-200 px-4 py-2"
        >
          {MODES.map(({ value, label }) => {
            const active = (value === "do") === doing;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                disabled={status !== "idle"}
                onClick={() => setMode(value)}
                className={`flex-1 rounded-control px-3 py-1.5 text-sm font-medium disabled:opacity-50 mobile:min-h-11 ${
                  active ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        {turns.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              {doing
                ? "Ask me to look something up or prepare a change. Nothing is saved until you confirm it."
                : "Ask how to do something in KDLMS. I can explain the steps and take you to the right screen."}
            </p>
            {examples.map(({ text }) => (
              <button
                key={text}
                type="button"
                onClick={() => send(text)}
                className="block w-full rounded-panel border border-slate-200 px-3 py-2 text-left text-sm text-slate-900 hover:bg-slate-50 mobile:min-h-11"
              >
                {text}
              </button>
            ))}
          </div>
        )}
        <div aria-live="polite" className="space-y-4">
          {turns.map((turn, index) => (
            <Turn key={index} turn={turn} />
          ))}
          {running && (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Spinner /> Thinking…
            </p>
          )}
        </div>
        {error && <Alert variant="error">{error}</Alert>}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}
        className="shrink-0 space-y-2 border-t border-slate-200 p-4"
      >
        <div className="flex items-end gap-2">
          <Textarea
            ref={inputRef}
            rows={2}
            aria-label="Message the Agent"
            placeholder="Ask about KDLMS"
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleInputKeyDown}
          />
          {running ? (
            <Button type="button" variant="secondary" aria-label="Stop" onClick={() => stop()}>
              <Square className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button type="submit" aria-label="Send" disabled={saving || !draft.trim()}>
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          {remaining === 0
            ? "No Agent messages left this month. "
            : remaining !== null &&
              `${remaining} ${remaining === 1 ? "message" : "messages"} left this month. `}
          The Agent can make mistakes.
        </p>
      </form>
    </section>
  );
}

/**
 * Replies are shown as plain text: the model's output is never trusted as HTML. Each card sits where
 * it came up in the chat.
 */
function Turn({ turn }: { turn: AgentTurn }) {
  const cardsAt = (position: number) =>
    turn.cards
      .filter((card) => card.position === position)
      .map((card, index) => <AgentCard key={index} card={card} />);
  return (
    <div className="space-y-2 text-sm">
      <p className="ml-8 whitespace-pre-line break-words rounded-panel bg-brand-50 px-3 py-2 text-slate-900">
        <span className="sr-only">You: </span>
        {turn.text}
      </p>
      {turn.messages.map((message, index) => (
        <Fragment key={index}>
          {message.role === "ASSISTANT" && message.text.trim() && (
            <p className="mr-4 whitespace-pre-line break-words text-slate-700">
              <span className="sr-only">Agent: </span>
              {message.text}
            </p>
          )}
          {cardsAt(index + 1)}
        </Fragment>
      ))}
      {turn.failed && <p className="text-xs text-slate-500">Not finished</p>}
    </div>
  );
}
