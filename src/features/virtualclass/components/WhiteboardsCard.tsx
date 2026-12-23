import { FileText, Link2Off, Pencil, Share2, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  deleteWhiteboard,
  getWhiteboardPdfUrl,
  listWhiteboards,
  shareWhiteboard,
  unshareWhiteboard,
  updateWhiteboard,
  type Whiteboard,
  WHITEBOARD_TITLE_MAX,
} from "@/api/whiteboards";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Spinner } from "@/components/ui/Spinner";
import { openPdfTab } from "../whiteboard/openPdfTab";
import { useBoardPages } from "../whiteboard/useBoardPages";
import { WhiteboardLabel } from "../whiteboard/WhiteboardLabel";

interface WhiteboardsCardProps {
  classId: string;
  /** False for an archived or over-limit class - its boards can then only be opened. */
  writable: boolean;
}

/** The whiteboards the tutor saved from a class's lessons, and whether the class can open them. */
export function WhiteboardsCard({ classId, writable }: WhiteboardsCardProps) {
  const boards = useBoardPages((page) => listWhiteboards(classId, page));
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<Whiteboard | null>(null);
  const [deleting, setDeleting] = useState<Whiteboard | null>(null);

  async function run(action: () => Promise<unknown>, fallback: string) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(getErrorMessage(err, fallback));
    }
  }

  const setShared = (board: Whiteboard, shared: boolean) =>
    run(async () => {
      await (shared ? shareWhiteboard : unshareWhiteboard)(classId, board.id);
      boards.reload();
    }, "We couldn't change who can open this whiteboard.");

  const actions = (board: Whiteboard) => [
    {
      label: "Open PDF",
      icon: FileText,
      onSelect: () =>
        void run(
          () => openPdfTab(() => getWhiteboardPdfUrl(classId, board.id)),
          "The whiteboard couldn't be opened.",
        ),
    },
    ...(writable
      ? [
          board.sharedAt
            ? {
                label: "Stop sharing",
                icon: Link2Off,
                onSelect: () => void setShared(board, false),
              }
            : {
                label: "Share with class",
                icon: Share2,
                onSelect: () => void setShared(board, true),
              },
          { label: "Rename", icon: Pencil, onSelect: () => setRenaming(board) },
          {
            label: "Delete",
            icon: Trash2,
            variant: "danger" as const,
            separated: true,
            onSelect: () => setDeleting(board),
          },
        ]
      : []),
  ];

  return (
    <Card>
      <h2 className="text-base font-semibold text-slate-900">Whiteboards</h2>
      <p className="mb-4 text-sm text-slate-500">
        Saved from your lessons. Share one to let everyone in the class, and their guardians, open
        it as a PDF.
      </p>
      {error && (
        <Alert variant="error" className="mb-2">
          {error}
        </Alert>
      )}
      {boards.error ? (
        <ErrorState message={boards.error} onRetry={boards.reload} />
      ) : !boards.data ? (
        <Spinner />
      ) : boards.data.content.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          No whiteboards yet. Save one during a lesson and it shows up here.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {boards.data.content.map((board) => (
              <li key={board.id} className="flex flex-wrap items-center gap-3 py-3">
                <WhiteboardLabel board={board} />
                {board.sharedAt ? (
                  <Badge variant="success">Shared</Badge>
                ) : (
                  <Badge variant="neutral">Only you</Badge>
                )}
                <ActionMenu ariaLabel={`Actions for ${board.title}`} items={actions(board)} />
              </li>
            ))}
          </ul>
          <Pagination page={boards.data} onPageChange={boards.goTo} />
        </>
      )}
      {renaming && (
        <RenameModal
          current={renaming.title}
          onClose={() => setRenaming(null)}
          onRename={async (title) => {
            await updateWhiteboard(classId, renaming.id, { title });
            setRenaming(null);
            boards.reload();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this whiteboard?"
          message={`"${deleting.title}" is permanently deleted${deleting.sharedAt ? ", and the class can no longer open it" : ""}.`}
          confirmLabel="Delete whiteboard"
          variant="danger"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteWhiteboard(classId, deleting.id);
            setDeleting(null);
            boards.reload();
          }}
        />
      )}
    </Card>
  );
}

function RenameModal({
  current,
  onRename,
  onClose,
}: {
  current: string;
  onRename: (title: string) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onRename(title.trim());
    } catch (err) {
      setError(getErrorMessage(err, "Failed to rename the whiteboard."));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Rename whiteboard" size="md">
      <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="Title" htmlFor="whiteboard-title">
          <Input
            id="whiteboard-title"
            value={title}
            maxLength={WHITEBOARD_TITLE_MAX}
            onChange={(event) => setTitle(event.target.value)}
          />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" loading={saving} disabled={title.trim() === ""}>
            Rename
          </Button>
        </div>
      </form>
    </Modal>
  );
}
