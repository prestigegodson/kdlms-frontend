import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, PartyPopper } from "lucide-react";
import type {
  AnswerCommand,
  AttemptClockView,
  PublicAnswerView,
  QuizAttemptView,
  SubmitConfirmationView,
} from "@/api/publicTakeHomeQuiz";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { QuestionCard } from "@/features/takeHomeQuizzes/public/components/QuestionCard";
import { QuestionNavStrip } from "@/features/takeHomeQuizzes/public/components/QuestionNavStrip";
import { QuizTimer } from "@/features/takeHomeQuizzes/public/components/QuizTimer";
import {
  type SaveStatus,
  SaveStatusIndicator,
} from "@/features/takeHomeQuizzes/public/components/SaveStatusIndicator";
import type { QuizTransport } from "@/features/takeHomeQuizzes/runner/quizTransport";
import { StimulusBody, StimulusPanel } from "@/features/takeHomeQuizzes/runner/StimulusPanel";
import { stimulusGroups } from "@/features/takeHomeQuizzes/runner/stimulusGroups";

type AnswersState = Record<string, PublicAnswerView>;

const AUTOSAVE_DEBOUNCE_MS = 1500;
/** Well under the server's `away-after` (90s), so an open page never reads as away. */
const HEARTBEAT_INTERVAL_MS = 30_000;

function bufferStorageKey(bufferKey: string): string {
  return `thq:${bufferKey}`;
}

function readBuffer(bufferKey: string): AnswersState | null {
  try {
    const raw = localStorage.getItem(bufferStorageKey(bufferKey));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as { answers: AnswersState };
    return parsed.answers ?? null;
  } catch {
    return null;
  }
}

function writeBuffer(bufferKey: string, answers: AnswersState) {
  try {
    localStorage.setItem(
      bufferStorageKey(bufferKey),
      JSON.stringify({ answers, updatedAt: Date.now() }),
    );
  } catch {
    // Private browsing / quota failures - the buffer is a convenience, never load-bearing.
  }
}

function clearBuffer(bufferKey: string) {
  try {
    localStorage.removeItem(bufferStorageKey(bufferKey));
    localStorage.removeItem(collapsedStorageKey(bufferKey));
  } catch {
    // Same as above.
  }
}

/** Which passages the student has hidden - a per-device reading preference, never sent anywhere. */
function collapsedStorageKey(bufferKey: string): string {
  return `thq:${bufferKey}:collapsed`;
}

function readCollapsed(bufferKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(collapsedStorageKey(bufferKey));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeCollapsed(bufferKey: string, collapsed: Set<string>) {
  try {
    localStorage.setItem(collapsedStorageKey(bufferKey), JSON.stringify([...collapsed]));
  } catch {
    // A convenience only.
  }
}

/** A mock exam answer given in parts counts once any part is filled in. */
function hasInteraction(answer: PublicAnswerView | undefined): boolean {
  const interaction = answer?.interaction;
  if (!interaction) return false;
  const parts = "parts" in interaction ? interaction.parts : null;
  if (!parts || typeof parts !== "object") return true;
  return Object.values(parts).some((part) => String(part).trim() !== "");
}

export interface QuizRunnerProps {
  /** The already-started attempt (from the caller's own `start()` call) - this component never itself calls start/resolve. */
  initialAttempt: QuizAttemptView;
  /** Everything network/auth-specific - see `quizTransport.ts`. */
  transport: QuizTransport;
  /** Called once submit (or auto-submit on timer expiry) succeeds, with the server's own confirmation (`revealResults` tells the caller whether to show the score/review right away). */
  onSubmitted: (confirmation: SubmitConfirmationView) => void;
  /** Called when submit fails outright, or the final save before it does (an autosave failure is silently retried) - the caller renders its own error chrome. */
  onError: (error: unknown) => void;
  /**
   * Where the sticky Previous/Next bar docks below `lg`: the viewport's bottom edge (the full-page
   * token path, a modal) or just above the portal's `MobileTabBar`.
   */
  dock?: "viewport" | "tabbar";
  /** Offers Submit throughout and accepts unanswered questions after a warning. Off: every question must be answered. */
  allowGaps?: boolean;
  /** What the submit dialog calls this. */
  noun?: string;
}

/**
 * The shared "attempt in progress" state machine (Phase 35I) - extracted out of
 * `TakeHomeQuizPublicPage` so the anonymous token path and the authenticated portal path
 * (`StudentQuizPage`) share one implementation of the timer, the autosave/localStorage
 * write-behind buffer, question navigation, and submit - the frontend mirror of the backend's
 * `TakeHomeQuizAttemptRunner` extraction. Deliberately does not own the interstitial or
 * submitted/error screens - those differ in chrome (full-viewport vs. portal shell) and stay with
 * each caller; this component starts already in progress, given `initialAttempt`.
 */
export function QuizRunner({
  initialAttempt,
  transport,
  onSubmitted,
  onError,
  dock = "viewport",
  allowGaps = false,
  noun = "quiz",
}: QuizRunnerProps) {
  const { bufferKey, saveAnswers, submit, renderQuestionImage } = transport;
  const [attempt, setAttempt] = useState(initialAttempt);
  const [answers, setAnswers] = useState<AnswersState>(() => {
    const buffered = readBuffer(bufferKey);
    return buffered ? { ...initialAttempt.answers, ...buffered } : initialAttempt.answers;
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  // Set once the student first reaches the last question - from then on the bar offers Submit
  // (disabled until every question is answered) and walks them back through the gaps in order.
  const [reachedEnd, setReachedEnd] = useState(() => initialAttempt.questions.length <= 1);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Every passage starts open - the first time a student reaches it they see it - and stays the way
  // they last left it, across questions and reloads.
  const [collapsedStimuli, setCollapsedStimuli] = useState<Set<string>>(() => readCollapsed(bufferKey));
  const [readerOpen, setReaderOpen] = useState(false);
  const [scrollPositions] = useState(() => new Map<string, number>());

  // An attempt's question set never changes, so neither does each question's type - what an
  // interactive answer is tagged with on save.
  const [questionTypes] = useState(
    () => new Map(initialAttempt.questions.map((question) => [question.id, question.questionType])),
  );

  // Mirrors `answers` synchronously - what's on screen right now, for the final save before submit.
  const answersRef = useRef(answers);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The latest answers not yet confirmed saved - null once the server has them.
  const pendingAnswersRef = useRef<AnswersState | null>(null);
  // Mirrors `submitting` for callbacks that outlive a render (the heartbeat interval, pagehide).
  const submittingRef = useRef(false);
  // The tail of the save chain: every save waits for the previous one, so an older full-state
  // save can never land after a newer one, and submit can wait for the last one to finish.
  const inFlightSaveRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    function handleOnline() {
      setOnline(true);
    }
    function handleOffline() {
      setOnline(false);
    }
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const toCommands = useCallback(
    (state: AnswersState): AnswerCommand[] =>
      Object.entries(state).map(([questionId, answer]) => ({
        questionId,
        selectedOptionIds: answer.selectedOptionIds ?? [],
        textAnswer: answer.textAnswer ?? null,
        interaction:
          answer.interaction && questionTypes.has(questionId)
            ? { type: questionTypes.get(questionId)!, response: answer.interaction }
            : null,
      })),
    [questionTypes],
  );

  const flushAnswers = useCallback(
    (toSave: AnswersState): Promise<void> => {
      if (Object.keys(toSave).length === 0) {
        if (pendingAnswersRef.current === toSave) {
          pendingAnswersRef.current = null;
        }
        return inFlightSaveRef.current;
      }
      setSaveStatus("saving");
      const commands = toCommands(toSave);
      const save = inFlightSaveRef.current
        .catch(() => undefined)
        .then(() => saveAnswers(commands))
        .then(
          (updated) => {
            setAttempt(updated);
            // Only a save of the latest state settles the buffer - a newer edit may already be
            // waiting behind this one.
            if (pendingAnswersRef.current === null || pendingAnswersRef.current === toSave) {
              pendingAnswersRef.current = null;
              clearBuffer(bufferKey);
            }
            setSaveStatus("saved");
          },
          (error: unknown) => {
            // The buffer already holds this exact state - a failed save is silently retried
            // on the next edit or flush; nothing typed is lost either way.
            setSaveStatus(navigator.onLine ? "saved" : "offline");
            throw error;
          },
        );
      inFlightSaveRef.current = save;
      return save;
    },
    [bufferKey, toCommands, saveAnswers],
  );

  // Flush any locally-buffered edits from a previous, interrupted session once, on mount - the
  // "resuming on another device / after a dropped connection" case. Deferred to a microtask so
  // this effect never calls setState synchronously from its own body (react-hooks/set-state-in-effect).
  useEffect(() => {
    const buffered = readBuffer(bufferKey);
    if (buffered) {
      pendingAnswersRef.current = buffered;
      queueMicrotask(() => void flushAnswers(buffered).catch(() => undefined));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount only
  }, []);

  const scheduleSave = useCallback(
    (next: AnswersState) => {
      pendingAnswersRef.current = next;
      writeBuffer(bufferKey, next);
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      saveTimeoutRef.current = setTimeout(() => {
        if (pendingAnswersRef.current) {
          void flushAnswers(pendingAnswersRef.current).catch(() => undefined);
        }
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [bufferKey, flushAnswers],
  );

  function handleAnswerChange(questionId: string, answer: PublicAnswerView) {
    // Built from the ref, not inside a setAnswers updater, so the pending save is recorded the
    // moment the student acts - never later, whenever React happens to render.
    const next = { ...answersRef.current, [questionId]: answer };
    answersRef.current = next;
    setAnswers(next);
    scheduleSave(next);
  }

  /** Saves any unsaved edits now; resolves once every save so far has reached the server. */
  function flushPending(): Promise<void> {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    return pendingAnswersRef.current
      ? flushAnswers(pendingAnswersRef.current)
      : inFlightSaveRef.current;
  }

  function handleBlurFlush() {
    void flushPending().catch(() => undefined);
  }

  const handleSubmit = useCallback(() => {
    // The ref too: the timer's `onExpire` can be a closure from before `submitting` re-rendered.
    if (submitting || submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setConfirmOpen(false);
    setSubmitting(true);
    // Submit carries everything on screen and the server saves it, unthrottled, before scoring - a
    // separate pre-submit autosave can be skipped by the portal's autosave throttle, losing a last
    // edit (e.g. the final item dropped just before Submit). Chained after any in-flight save, so
    // an older autosave never lands after it.
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    const finalAnswers = toCommands(answersRef.current);
    inFlightSaveRef.current
      .catch(() => undefined)
      .then(() => submit(finalAnswers))
      .then((confirmation) => {
        clearBuffer(bufferKey);
        onSubmitted(confirmation);
      })
      .catch((error: unknown) => onError(error))
      .finally(() => {
        submittingRef.current = false;
        setSubmitting(false);
      });
  }, [bufferKey, toCommands, submit, submitting, onSubmitted, onError]);

  // Pause-on-leave (V152): the server stops this attempt's clock while the student is away - the
  // page closed, a phone backgrounded, the connection lost - and moves `deadlineAt` forward by the
  // time away on their next request. An open page heartbeats so it never reads as away, re-checks
  // the clock the moment it's visible or online again, and says so explicitly as it goes away.
  const pausable = !!attempt.pauseTimerOnLeave && !!transport.heartbeat;
  const heartbeatRef = useRef(transport.heartbeat);
  const pauseRef = useRef(transport.pause);
  useEffect(() => {
    heartbeatRef.current = transport.heartbeat;
    pauseRef.current = transport.pause;
  });

  /**
   * Resolves with the server's clock, or null when the heartbeat failed or was skipped. Doesn't put
   * it on screen - see `applyClock` - so the expiry check can submit without re-arming the timer.
   */
  const sendHeartbeat = useCallback((): Promise<AttemptClockView | null> => {
    const send = heartbeatRef.current;
    if (!send || submittingRef.current) {
      return Promise.resolve(null);
    }
    // Chained into the save chain, so a heartbeat never races an autosave or the submit for the
    // same attempt row.
    const beat = inFlightSaveRef.current.catch(() => undefined).then(() => send());
    inFlightSaveRef.current = beat.then(
      () => undefined,
      () => undefined,
    );
    return beat.then(
      (clock) => clock,
      () => null,
    );
  }, []);

  const applyClock = useCallback((clock: AttemptClockView | null) => {
    if (clock) {
      setAttempt((current) => ({ ...current, deadlineAt: clock.deadlineAt, serverTime: clock.serverTime }));
    }
  }, []);

  const refreshClock = useCallback(() => {
    void sendHeartbeat().then(applyClock);
  }, [sendHeartbeat, applyClock]);

  useEffect(() => {
    if (!pausable) {
      return;
    }
    const interval = setInterval(refreshClock, HEARTBEAT_INTERVAL_MS);
    function handleVisibility() {
      if (document.visibilityState === "visible") {
        refreshClock();
      }
    }
    function handleOnline() {
      refreshClock();
    }
    function handlePageHide() {
      if (!submittingRef.current) {
        void pauseRef.current?.().catch(() => undefined);
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [pausable, refreshClock]);

  // A paused clock's deadline on screen is stale until the server has credited the time away -
  // a phone back from the background must not auto-submit on it. Ask the server first, and submit
  // only if time really is up; otherwise the refreshed deadline re-arms the timer.
  const handleExpire = useCallback(() => {
    if (!pausable) {
      handleSubmit();
      return;
    }
    void sendHeartbeat().then((clock) => {
      const remaining = clock?.deadlineAt
        ? new Date(clock.deadlineAt).getTime() - new Date(clock.serverTime).getTime()
        : 0;
      if (remaining <= 0) {
        handleSubmit();
      } else {
        applyClock(clock);
      }
    });
  }, [pausable, sendHeartbeat, applyClock, handleSubmit]);

  const questions = attempt.questions;
  const answeredIndexes = useMemo(() => {
    const indexes = new Set<number>();
    questions.forEach((question, index) => {
      const answer = answers[question.id];
      const hasSelection = (answer?.selectedOptionIds?.length ?? 0) > 0;
      const hasText = !!answer?.textAnswer?.trim();
      if (hasSelection || hasText || hasInteraction(answer)) {
        indexes.add(index);
      }
    });
    return indexes;
  }, [questions, answers]);

  const unansweredIndexes = useMemo(
    () =>
      Array.from({ length: questions.length }, (_, index) => index).filter(
        (index) => !answeredIndexes.has(index),
      ),
    [questions.length, answeredIndexes],
  );

  // The next gap after this question, wrapping round to the start - never the current one.
  const nextUnansweredIndex = useMemo(
    () =>
      unansweredIndexes.find((index) => index > currentIndex) ??
      unansweredIndexes.find((index) => index !== currentIndex) ??
      null,
    [unansweredIndexes, currentIndex],
  );

  function goTo(index: number) {
    setCurrentIndex(index);
    if (index === questions.length - 1) {
      setReachedEnd(true);
    }
  }

  const reviewing = reachedEnd || currentIndex === questions.length - 1;
  const currentQuestion = questions[currentIndex];
  const groups = useMemo(() => stimulusGroups(questions, attempt.stimuli), [questions, attempt.stimuli]);
  const currentGroup = currentQuestion?.stimulusId ? groups.get(currentQuestion.stimulusId) : undefined;
  const currentCollapsed = currentGroup ? collapsedStimuli.has(currentGroup.stimulus.id) : false;
  // IELTS-style split view from `lg` up: the passage on the left, the question on the right.
  const split = currentGroup?.stimulus.kind === "PASSAGE" && !currentCollapsed;
  const renderStimulusImage = (fileId: string, alt: string) => renderQuestionImage(fileId, alt, "prompt");

  function toggleStimulus(stimulusId: string) {
    setCollapsedStimuli((current) => {
      const next = new Set(current);
      if (next.has(stimulusId)) next.delete(stimulusId);
      else next.add(stimulusId);
      writeCollapsed(bufferKey, next);
      return next;
    });
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <SaveStatusIndicator status={online ? saveStatus : "offline"} />
        <QuizTimer
          deadlineAt={attempt.deadlineAt}
          serverTime={attempt.serverTime}
          onExpire={handleExpire}
        />
      </div>

      <div className="mb-4">
        <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
          <span className="font-display font-semibold text-slate-900">
            Question {currentIndex + 1} of {questions.length}
          </span>
          <span className="text-slate-500">{answeredIndexes.size} answered</span>
        </div>
        <div
          role="progressbar"
          aria-label="Questions answered"
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-valuenow={answeredIndexes.size}
          className="h-2.5 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className="h-full rounded-full bg-brand-500 transition-[width] duration-300"
            style={{ width: `${questions.length === 0 ? 0 : (answeredIndexes.size / questions.length) * 100}%` }}
          />
        </div>
        {questions.length > 0 && unansweredIndexes.length === 0 && (
          <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-green-600">
            <PartyPopper className="h-4 w-4" aria-hidden="true" />
            All done! Ready to submit.
          </p>
        )}
      </div>

      {questions.length > 1 && (
        <div className="mb-4">
          <QuestionNavStrip
            count={questions.length}
            currentIndex={currentIndex}
            answeredIndexes={answeredIndexes}
            onSelect={goTo}
            groups={[...groups.values()].map((group) => ({ first: group.first, last: group.last, name: group.name }))}
          />
        </div>
      )}

      {currentQuestion && (
        <div
          data-testid="question-layout"
          className={split ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-6" : undefined}
        >
          {currentGroup && (
            <div
              className={`mb-4 ${split ? "lg:sticky lg:top-4 lg:mb-0" : ""}`}
              data-testid="stimulus-column"
            >
              <StimulusPanel
                key={currentGroup.stimulus.id}
                stimulus={currentGroup.stimulus}
                name={currentGroup.name}
                rangeLabel={currentGroup.rangeLabel}
                collapsed={currentCollapsed}
                onToggle={() => toggleStimulus(currentGroup.stimulus.id)}
                onExpand={() => setReaderOpen(true)}
                renderImage={renderStimulusImage}
                scrollPositions={scrollPositions}
              />
            </div>
          )}
          <div onBlur={handleBlurFlush} className="min-w-0">
            <QuestionCard
              question={currentQuestion}
              answer={answers[currentQuestion.id]}
              answered={answeredIndexes.has(currentIndex)}
              onChange={(answer) => handleAnswerChange(currentQuestion.id, answer)}
              renderImage={renderQuestionImage}
              stackOptions={currentGroup?.stimulus.kind === "PASSAGE"}
            />
          </div>
        </div>
      )}

      {reviewing && !allowGaps && unansweredIndexes.length > 0 && (
        <p className="mt-6 -mb-4 text-right text-sm text-slate-500" data-testid="unanswered-hint">
          Answer {unansweredIndexes.length} more question{unansweredIndexes.length === 1 ? "" : "s"} to
          submit
        </p>
      )}

      {/* Docked to the bottom so a long passage above the question never pushes navigation off-screen. */}
      <div
        className={`sticky z-10 mt-6 flex items-center justify-between gap-2 border-t border-slate-200 bg-white/95 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))] ${
          dock === "tabbar" ? "bottom-tabbar-safe lg:bottom-0" : "bottom-0"
        }`}
        data-testid="quiz-action-bar"
      >
        <Button
          variant="secondary"
          onClick={() => goTo(Math.max(0, currentIndex - 1))}
          disabled={currentIndex === 0}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {/* Room for the Passage / Next unanswered buttons on a narrow phone - the label stays for screen readers. */}
          <span className={currentGroup?.stimulus.kind === "PASSAGE" || reviewing || allowGaps ? "max-sm:sr-only" : undefined}>
            Previous
          </span>
        </Button>
        {currentGroup?.stimulus.kind === "PASSAGE" && (
          <Button variant="ghost" className="lg:hidden" onClick={() => setReaderOpen(true)}>
            <BookOpen className="h-4 w-4" aria-hidden="true" /> Passage
          </Button>
        )}
        {!reviewing ? (
          <div className="flex items-center gap-2">
            {allowGaps && (
              <Button variant="secondary" onClick={() => setConfirmOpen(true)} loading={submitting}>
                Submit
              </Button>
            )}
            <Button onClick={() => goTo(Math.min(questions.length - 1, currentIndex + 1))}>
              Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {nextUnansweredIndex !== null && (
              <Button variant="secondary" onClick={() => goTo(nextUnansweredIndex)}>
                Next unanswered <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
            <Button
              onClick={() => setConfirmOpen(true)}
              loading={submitting}
              disabled={!allowGaps && unansweredIndexes.length > 0}
            >
              {/* Short where it shares the bar with Next on a phone. */}
              {allowGaps ? "Submit" : `Submit ${noun}`}
            </Button>
          </div>
        )}
      </div>

      {readerOpen && currentGroup && (
        <Modal
          open
          onClose={() => setReaderOpen(false)}
          title={currentGroup.stimulus.title?.trim() || currentGroup.name}
          size="xxl"
          fullScreenOnMobile
        >
          <p className="mb-3 text-sm font-medium text-slate-500">{currentGroup.rangeLabel}</p>
          <StimulusBody stimulus={currentGroup.stimulus} renderImage={renderStimulusImage} />
          <div className="sticky bottom-0 mt-6 bg-white pt-3">
            <Button className="w-full" onClick={() => setReaderOpen(false)}>
              Back to question {currentIndex + 1}
            </Button>
          </div>
        </Modal>
      )}

      {confirmOpen && (
        <ConfirmDialog
          title={`Submit ${noun}?`}
          confirmLabel={`Submit ${noun}`}
          onConfirm={async () => {
            // Without allowGaps only the timer may submit with gaps - never a stale confirm dialog.
            if (allowGaps || unansweredIndexes.length === 0) {
              handleSubmit();
            }
          }}
          onClose={() => setConfirmOpen(false)}
          message={
            <p>
              {unansweredIndexes.length > 0
                ? `You haven't answered ${unansweredIndexes.length} of ${questions.length} questions. Unanswered questions count as wrong.`
                : `You've answered all ${questions.length} question${questions.length === 1 ? "" : "s"}.`}{" "}
              Once submitted, you can&apos;t change your answers.
            </p>
          }
        />
      )}
    </div>
  );
}
