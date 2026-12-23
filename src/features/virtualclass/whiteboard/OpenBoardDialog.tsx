import { useState } from "react";
import { getErrorMessage } from "@/api/client";
import { listWhiteboards, type Whiteboard } from "@/api/whiteboards";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { BoardFileError } from "./boardJpeg";
import { type BoardSaver, useSaverState } from "./boardSaver";
import { useBoardPages } from "./useBoardPages";
import { WhiteboardLabel } from "./WhiteboardLabel";

/** During a call: the class's saved boards, to go on with one of them. */
export function OpenBoardDialog({ saver, onClose }: { saver: BoardSaver; onClose: () => void }) {
  const { dirty, progress } = useSaverState(saver);
  const boards = useBoardPages((page) => listWhiteboards(saver.classId, page));
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(board: Whiteboard) {
    setOpeningId(board.id);
    setError(null);
    try {
      await saver.open(board);
      onClose();
    } catch (err) {
      setError(
        err instanceof BoardFileError
          ? err.message
          : getErrorMessage(err, "The whiteboard couldn't be opened. Check your connection."),
      );
      setOpeningId(null);
    }
  }

  return (
    // Not closed while a board is on its way, or it would replace this one unexpectedly.
    <Modal
      open
      onClose={openingId ? () => undefined : onClose}
      title="Open a saved whiteboard"
      size="xl"
    >
      <div className="flex flex-col gap-4">
        {error && <Alert variant="error">{error}</Alert>}
        {dirty && (
          <Alert variant="warning">
            Your whiteboard has changes that aren't saved. Opening another one replaces it, so save
            it first if you want to keep it.
          </Alert>
        )}
        {boards.error ? (
          <ErrorState message={boards.error} onRetry={boards.reload} />
        ) : !boards.data ? (
          <Skeleton className="h-40" />
        ) : boards.data.content.length === 0 ? (
          <p className="text-sm text-slate-500">This class has no saved whiteboards yet.</p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100">
              {boards.data.content.map((board) => (
                <li key={board.id} className="flex items-center justify-between gap-3 py-3">
                  <WhiteboardLabel board={board} />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={`${dirty ? "Replace with" : "Open"} ${board.title}`}
                    loading={openingId === board.id}
                    disabled={openingId !== null || progress !== null}
                    onClick={() => void open(board)}
                  >
                    {dirty ? "Replace" : "Open"}
                  </Button>
                </li>
              ))}
            </ul>
            <Pagination page={boards.data} onPageChange={boards.goTo} />
          </>
        )}
      </div>
    </Modal>
  );
}
