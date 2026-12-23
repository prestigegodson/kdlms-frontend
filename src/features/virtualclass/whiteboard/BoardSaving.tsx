import { FolderOpen, Save } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { WHITEBOARD_TITLE_MAX } from "@/api/whiteboards";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { type BoardSaver, saveErrorMessage, useSaverState } from "./boardSaver";
import { ToolButton } from "./BoardToolbar";
import { OpenBoardDialog } from "./OpenBoardDialog";

/** The tutor's toolbar buttons for saving the board and opening a saved one. */
export function SaveTools({ saver }: { saver: BoardSaver }) {
  const { dirty } = useSaverState(saver);
  const [showing, setShowing] = useState<"save" | "open" | null>(null);
  const close = () => setShowing(null);
  return (
    <>
      <ToolButton
        label={dirty ? "Save whiteboard (unsaved changes)" : "Save whiteboard"}
        onClick={() => setShowing("save")}
      >
        <Save className="h-5 w-5" aria-hidden="true" />
        {dirty && <span className="ml-0.5 h-2 w-2 rounded-full bg-brand-500" aria-hidden="true" />}
      </ToolButton>
      <ToolButton label="Open a saved whiteboard" onClick={() => setShowing("open")}>
        <FolderOpen className="h-5 w-5" aria-hidden="true" />
      </ToolButton>
      <Modal open={showing === "save"} onClose={close} title="Save whiteboard" size="md">
        <SaveBoardForm saver={saver} onSaved={close} />
      </Modal>
      {showing === "open" && <OpenBoardDialog saver={saver} onClose={close} />}
    </>
  );
}

/** Carries on saving if it is closed. */
function SaveBoardForm({ saver, onSaved }: { saver: BoardSaver; onSaved?: () => void }) {
  const { title: savedTitle, progress, shared } = useSaverState(saver);
  const [title, setTitle] = useState(savedTitle);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const busy = progress !== null;
  const blank = title.trim() === "";

  async function save(share: boolean) {
    setError(null);
    try {
      await saver.save(title, share);
      onSaved?.();
    } catch (err) {
      setError(saveErrorMessage(err));
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && !blank) void save(false);
  };

  return (
    <form className="flex flex-col gap-4 text-left" onSubmit={submit}>
      {error && <Alert variant="error">{error}</Alert>}
      <FormField label="Title" htmlFor={titleId}>
        <Input
          id={titleId}
          value={title}
          maxLength={WHITEBOARD_TITLE_MAX}
          disabled={busy}
          onChange={(event) => setTitle(event.target.value)}
        />
      </FormField>
      <p className="text-sm text-slate-600">
        {shared
          ? "Students and guardians can already open this whiteboard, and will see your changes."
          : "Only you can open a saved whiteboard until you share it with the class."}
      </p>
      <SaveProgress saver={saver} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {!shared && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy || blank}
            onClick={() => void save(true)}
          >
            Save and share
          </Button>
        )}
        <Button type="submit" disabled={busy || blank}>
          Save
        </Button>
      </div>
    </form>
  );
}

function SaveProgress({ saver }: { saver: BoardSaver }) {
  const { progress } = useSaverState(saver);
  if (progress === null) return null;
  const percent = Math.round(progress * 100);
  return (
    <div className="flex items-center gap-3 text-sm text-slate-600">
      <span className="shrink-0">Saving… {percent}%</span>
      <div
        role="progressbar"
        aria-label="Saving whiteboard"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"
      >
        <div className="h-full bg-brand-500" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** Takes the board's place until the tutor decides what to do with it. */
export function DraftPrompt({ saver }: { saver: BoardSaver }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-white p-6 text-center">
      <h2 className="font-display text-lg font-medium text-slate-900">
        Restore your unsaved whiteboard?
      </h2>
      <p className="max-w-md text-sm text-slate-600">
        This device kept a whiteboard from this lesson that wasn't saved. Discarding it can't be
        undone.
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={() => saver.discardDraft()}>
          Discard
        </Button>
        <Button type="button" onClick={() => saver.restoreDraft()}>
          Restore
        </Button>
      </div>
    </div>
  );
}

/** On the screen after a call: nothing, unless the tutor left with changes that weren't saved. */
export function SaveAfterCall({ saver }: { saver: BoardSaver }) {
  const { dirty } = useSaverState(saver);
  const [unsaved] = useState(dirty);
  if (!unsaved) return null;
  return (
    <section
      aria-label="Your whiteboard"
      className="flex flex-col gap-4 border-t border-slate-200 px-6 py-5"
    >
      {dirty ? (
        <>
          <Alert variant="warning">Your whiteboard has changes that aren't saved.</Alert>
          <SaveBoardForm saver={saver} />
        </>
      ) : (
        <Alert variant="success">Your whiteboard is saved. Find it on the class page.</Alert>
      )}
    </section>
  );
}

interface EndLessonDialogProps {
  saver: BoardSaver;
  title: string;
  message: string;
  confirmLabel: string;
  onEnd: () => Promise<void>;
  onClose: () => void;
}

/** Confirms ending a lesson for everyone, and offers to save the whiteboard first. */
export function EndLessonDialog(props: EndLessonDialogProps) {
  const { dirty } = useSaverState(props.saver);
  // Stays as it opened: saving is the first half of "Save and end".
  const [unsaved] = useState(dirty);
  if (unsaved) return <EndUnsavedDialog {...props} />;
  const { title, message, confirmLabel, onEnd, onClose } = props;
  return (
    <ConfirmDialog
      title={title}
      message={message}
      confirmLabel={confirmLabel}
      variant="danger"
      onConfirm={onEnd}
      onClose={onClose}
    />
  );
}

function EndUnsavedDialog({ saver, title, message, onEnd, onClose }: EndLessonDialogProps) {
  const { progress } = useSaverState(saver);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = ending || progress !== null;

  async function end(save: boolean) {
    setEnding(true);
    setError(null);
    try {
      if (save && saver.getState().dirty) await saver.save(saver.getState().title);
      await onEnd();
    } catch (err) {
      setError(
        saver.getState().dirty && save
          ? saveErrorMessage(err)
          : "The lesson didn't end. Try again.",
      );
      setEnding(false);
    }
  }

  return (
    // Not closed while busy, or the lesson would end after the tutor had changed their mind.
    <Modal open onClose={busy ? () => undefined : onClose} title={title}>
      <div className="flex flex-col gap-4">
        {error && <Alert variant="error">{error}</Alert>}
        <p className="text-sm text-slate-700">{message}</p>
        <Alert variant="warning">Your whiteboard has changes that aren't saved.</Alert>
        <SaveProgress saver={saver} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => void end(false)}>
            End without saving
          </Button>
          <Button type="button" disabled={busy} onClick={() => void end(true)}>
            Save and end
          </Button>
        </div>
      </div>
    </Modal>
  );
}
