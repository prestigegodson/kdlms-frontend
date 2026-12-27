import { Send, Square, X } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef } from "react";
import type { Role } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { Textarea } from "@/components/ui/Textarea";
import { sendMessage } from "@/features/agent/runAgent";
import { useGuideTools } from "@/features/agent/useGuideTools";
import { BELOW_LG_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import type { NavItem } from "@/layouts/PortalShell";
import { type AgentTurn, useAgentStore } from "@/stores/agentStore";

const MAX_MESSAGE_LENGTH = 4_000;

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
  const { turns, status, error, draft, remaining, setOpen, setDraft, stop, newChat } =
    useAgentStore();
  const tools = useGuideTools(navItems, role);
  const belowLg = useMediaQuery(BELOW_LG_QUERY);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const running = status === "running";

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
  const examples = EXAMPLES.filter((example) => visible.has(example.href)).slice(0, 3);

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
          <Button variant="ghost" size="sm" onClick={newChat}>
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

      <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        {turns.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              Ask how to do something in KDLMS. I can explain the steps and take you to the right
              screen.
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
            <Button type="submit" aria-label="Send" disabled={!draft.trim()}>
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

/** Replies are shown as plain text: the model's output is never trusted as HTML. */
function Turn({ turn }: { turn: AgentTurn }) {
  const replies = turn.messages.filter(
    (message) => message.role === "ASSISTANT" && message.text.trim(),
  );
  return (
    <div className="space-y-2 text-sm">
      <p className="ml-8 whitespace-pre-line break-words rounded-panel bg-brand-50 px-3 py-2 text-slate-900">
        <span className="sr-only">You: </span>
        {turn.text}
      </p>
      {replies.map((message, index) => (
        <p key={index} className="mr-4 whitespace-pre-line break-words text-slate-700">
          <span className="sr-only">Agent: </span>
          {message.text}
        </p>
      ))}
      {turn.failed && <p className="text-xs text-slate-500">Not finished</p>}
    </div>
  );
}
