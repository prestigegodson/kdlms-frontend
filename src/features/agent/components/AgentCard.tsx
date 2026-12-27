import { lazy, Suspense } from "react";
import { Link } from "react-router";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CredentialsReveal } from "@/components/ui/CredentialsReveal";
import { Textarea } from "@/components/ui/Textarea";
import { MAX_MESSAGE_LENGTH } from "@/features/agent/doTools/messages";
import { cancelCard, confirmCard } from "@/features/agent/runAgent";
import { LearnerCredentialsNotice } from "@/features/virtualclass/components/LearnerCredentialsNotice";
import { BELOW_LG_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { type AgentCard as Card, useAgentStore } from "@/stores/agentStore";

// Brings in KaTeX, so it is only downloaded for a card that has maths on it.
const MathText = lazy(() =>
  import("@/features/lessonNotes/components/MathText").then((module) => ({
    default: module.MathText,
  })),
);

/** A change waiting for Confirm, what became of it, or something to look at. */
export function AgentCard({ card }: { card: Card }) {
  const cardText = useAgentStore((state) => state.cardText);
  const setCardText = useAgentStore((state) => state.setCardText);
  const setOpen = useAgentStore((state) => state.setOpen);
  const belowLg = useMediaQuery(BELOW_LG_QUERY);
  const { status, text, message } = card;
  const open = status === "pending" || status === "saving";

  return (
    <section
      aria-label={card.title}
      className="space-y-3 rounded-2xl border border-neutral-200 p-4 text-sm text-neutral-900 dark:border-agent-border dark:text-neutral-100"
    >
      <h3 className="text-[15px] font-semibold">{card.title}</h3>
      <dl className="space-y-1.5">
        {card.rows.map((row, index) => (
          <div key={index} className="flex justify-between gap-3">
            <dt className="shrink-0 basis-2/5 break-words text-neutral-500 dark:text-neutral-400">
              {row.label}
            </dt>
            <dd className="min-w-0 break-words text-right">
              {row.before !== undefined && (
                <>
                  <span className="sr-only">From </span>
                  <span className="text-neutral-500 dark:text-neutral-400 line-through">
                    {row.before}
                  </span>
                  <span className="sr-only"> to</span>{" "}
                </>
              )}
              <span className={row.before !== undefined ? "font-medium" : ""}>
                {row.after.includes("\\(") ? (
                  <Suspense fallback={row.after}>
                    <MathText text={row.after} />
                  </Suspense>
                ) : (
                  row.after
                )}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      {text !== undefined &&
        (open ? (
          <Textarea
            aria-label="Message to send"
            rows={6}
            maxLength={MAX_MESSAGE_LENGTH}
            disabled={status === "saving"}
            value={cardText}
            onChange={(event) => setCardText(event.target.value)}
          />
        ) : (
          <p className="whitespace-pre-line break-words rounded-panel bg-neutral-100 p-2 dark:bg-agent-raised">
            {text}
          </p>
        ))}
      {card.notes.map((note) => (
        <p key={note} className="text-xs text-neutral-600 dark:text-neutral-400">
          {note}
        </p>
      ))}
      {card.link && (
        <Link
          to={card.link.path}
          onClick={() => belowLg && setOpen(false)}
          className="inline-block font-medium text-brand-600 hover:underline dark:text-brand-200"
        >
          {card.link.label}
        </Link>
      )}
      {open && message && <Alert variant="warning">{message}</Alert>}
      {status === "saved" && <Alert variant="success">{message}</Alert>}
      {(status === "failed" || status === "unknown") && (
        <Alert variant={status === "failed" ? "error" : "warning"}>{message}</Alert>
      )}
      {status === "declined" && (
        <p className="text-neutral-500 dark:text-neutral-400">Cancelled. Nothing was saved.</p>
      )}
      {card.credentials &&
        ("loginId" in card.credentials ? (
          <LearnerCredentialsNotice
            learnerName={card.credentials.learnerName}
            credentials={card.credentials}
          />
        ) : (
          <CredentialsReveal {...card.credentials} />
        ))}
      {open && (
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={status === "saving"}
            onClick={() => cancelCard()}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            loading={status === "saving"}
            disabled={text !== undefined && !cardText.trim()}
            onClick={() => void confirmCard()}
          >
            {card.confirmLabel ?? "Confirm"}
          </Button>
        </div>
      )}
    </section>
  );
}
