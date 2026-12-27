import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  type LucideIcon,
  Moon,
  Square,
  SquarePen,
  Sun,
  X,
  Zap,
} from "lucide-react";
import { Fragment, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { Role } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { Spinner } from "@/components/ui/Spinner";
import { withoutBold } from "@/features/agent/boldText";
import { AgentCard } from "@/features/agent/components/AgentCard";
import { AgentText } from "@/features/agent/components/AgentText";
import { sendMessage } from "@/features/agent/runAgent";
import { useDoTools } from "@/features/agent/useDoTools";
import { useGuideTools } from "@/features/agent/useGuideTools";
import { BELOW_LG_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import type { NavItem } from "@/layouts/PortalShell";
import { type AgentMode, type AgentTurn, useAgentStore } from "@/stores/agentStore";

const MAX_MESSAGE_LENGTH = 4_000;
const THEME_KEY = "kdlms.agentTheme";

const MODES: { value: AgentMode; label: string; Icon: LucideIcon }[] = [
  { value: "guide", label: "Guide", Icon: BookOpen },
  { value: "do", label: "Do", Icon: Zap },
];

/** Offered only when the user has the tool. The first four that apply show. */
const DO_EXAMPLES = [
  { tool: "register_student", text: "Register a new pupil" },
  { tool: "adjust_student_fee", text: "Give a pupil 10% off tuition this term" },
  { tool: "draft_invoice", text: "Preview a bill for a new child" },
  { tool: "message_parents", text: "Write to my class about sports day" },
  { tool: "my_classes", text: "Which classes do I teach?" },
  { tool: "assign_subject_teacher", text: "Assign a teacher to a subject" },
  { tool: "add_session", text: "Add an extra session" },
  { tool: "draft_quiz", text: "Create a take-home quiz" },
  { tool: "draft_lesson_note", text: "Write a lesson note" },
  { tool: "add_learner", text: "Add a learner" },
  { tool: "upcoming_sessions", text: "What sessions do I have this week?" },
];

/** Offered only when the page they're about is in the user's menu. The first four that apply show. */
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

function savedDark(): boolean {
  try {
    return window.localStorage.getItem(THEME_KEY) === "dark";
  } catch {
    return false;
  }
}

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
  const [dark, setDark] = useState(savedDark);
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

  function toggleTheme() {
    setDark(!dark);
    try {
      window.localStorage.setItem(THEME_KEY, dark ? "light" : "dark");
    } catch {
      // Storage is blocked: the choice lasts until the panel closes.
    }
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
  ).slice(0, 4);

  return (
    <section
      ref={panelRef}
      role="dialog"
      aria-label="KDLMS Agent"
      tabIndex={-1}
      onKeyDown={handlePanelKeyDown}
      className={`${dark ? "dark " : ""}fixed inset-0 z-40 flex flex-col bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-neutral-900 outline-none dark:bg-agent-panel dark:text-neutral-100 lg:left-auto lg:w-agent lg:border-l lg:border-neutral-200 dark:lg:border-agent-border`}
    >
      <header className="flex h-16 shrink-0 items-center gap-1 pl-5 pr-3">
        <h2 className="flex-1 font-display text-lg font-semibold">KDLMS Agent</h2>
        {turns.length > 0 && (
          <IconButton label="New chat" onClick={newChat} disabled={saving}>
            <SquarePen className="h-5 w-5" aria-hidden="true" />
          </IconButton>
        )}
        <IconButton label={dark ? "Use light theme" : "Use dark theme"} onClick={toggleTheme}>
          {dark ? (
            <Sun className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Moon className="h-5 w-5" aria-hidden="true" />
          )}
        </IconButton>
        <IconButton label="Close Agent" onClick={() => setOpen(false)}>
          <X className="h-5 w-5" aria-hidden="true" />
        </IconButton>
      </header>

      <div className="flex flex-1 flex-col space-y-6 overflow-y-auto overscroll-contain px-5 py-2">
        {turns.length === 0 && (
          <div className="mt-auto">
            <h3 className="font-display text-3xl font-semibold">
              {doing ? "What should I do for you?" : "What can I help you with?"}
            </h3>
            {doing && (
              <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
                Nothing is saved until you confirm it.
              </p>
            )}
            <div className="mt-4">
              {examples.map(({ text }) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => send(text)}
                  className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-panel px-2 py-2 text-left text-[15px] hover:bg-neutral-100 dark:hover:bg-agent-raised"
                >
                  {text}
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </div>
        )}
        <div aria-live="polite" className="space-y-6">
          {turns.map((turn, index) => (
            <Turn key={index} turn={turn} />
          ))}
          {running && (
            <p className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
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
        className="shrink-0 px-3.5 pb-3 pt-2"
      >
        <div className="rounded-3xl border border-neutral-200 bg-white p-2.5 shadow-lg shadow-black/5 focus-within:border-brand-500 focus-within:ring-1 focus-within:ring-brand-500 dark:border-agent-border dark:bg-agent-raised dark:focus-within:border-brand-400 dark:focus-within:ring-brand-400">
          {/* The box around it shows the focus instead. */}
          <textarea
            ref={inputRef}
            rows={2}
            aria-label="Message the Agent"
            placeholder="Ask about KDLMS"
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleInputKeyDown}
            className="block w-full resize-none bg-transparent px-2 py-1.5 text-[15px] placeholder:text-neutral-500 focus:!outline-none dark:placeholder:text-neutral-400 mobile:text-base"
          />
          <div className="mt-1 flex items-center justify-between">
            {canDo ? (
              <div
                role="group"
                aria-label="Agent mode"
                className="flex rounded-full bg-neutral-100 p-0.5 dark:bg-agent-track"
              >
                {MODES.map(({ value, label, Icon }) => {
                  const active = (value === "do") === doing;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      disabled={status !== "idle"}
                      onClick={() => setMode(value)}
                      className={`flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium disabled:opacity-50 mobile:h-11 ${
                        active
                          ? "bg-white shadow-sm dark:bg-agent-selected"
                          : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span />
            )}
            {running ? (
              <button
                type="button"
                aria-label="Stop"
                onClick={() => stop()}
                className={ROUND_BUTTON}
              >
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label="Send"
                disabled={saving || !draft.trim()}
                className={ROUND_BUTTON}
              >
                <ArrowUp className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 text-center text-xs text-neutral-500 dark:text-neutral-400">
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

const ROUND_BUTTON =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-white transition-colors hover:bg-neutral-700 disabled:bg-neutral-400 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 dark:disabled:bg-neutral-500 mobile:h-11 mobile:w-11";

interface IconButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}

function IconButton({ label, onClick, disabled, children }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-agent-raised mobile:h-11 mobile:w-11"
    >
      {children}
    </button>
  );
}

/** Each card sits where it came up in the chat. */
function Turn({ turn }: { turn: AgentTurn }) {
  const cardsAt = (position: number) =>
    turn.cards
      .filter((card) => card.position === position)
      .map((card, index) => <AgentCard key={index} card={card} />);
  const last = turn.messages[turn.messages.length - 1];
  const answer = last?.role === "ASSISTANT" && !last.toolCalls?.length ? last.text : "";
  return (
    <div className="space-y-4 text-[15px] leading-6">
      <p className="ml-auto w-fit max-w-[85%] whitespace-pre-line break-words rounded-3xl rounded-br-md bg-brand-50 px-4 py-2.5 dark:bg-agent-raised">
        <span className="sr-only">You: </span>
        {turn.text}
      </p>
      {turn.messages.map((message, index) => (
        <Fragment key={index}>
          {message.role === "ASSISTANT" && message.text.trim() && (
            <div>
              <span className="sr-only">Agent: </span>
              <AgentText text={message.text} />
            </div>
          )}
          {cardsAt(index + 1)}
        </Fragment>
      ))}
      {answer && <CopyButton text={withoutBold(answer)} />}
      {turn.failed && (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">Not finished</p>
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2_000);
      },
      () => undefined,
    );
  }

  // Old browsers have no clipboard, and neither does a page served without HTTPS.
  if (!navigator.clipboard) {
    return null;
  }
  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : "Copy reply"}
      title={copied ? "Copied" : "Copy reply"}
      onClick={copy}
      className="-ml-2 flex h-8 w-8 items-center justify-center rounded-control text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-agent-raised mobile:-ml-3 mobile:h-11 mobile:w-11"
    >
      {copied ? (
        <Check className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Copy className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
