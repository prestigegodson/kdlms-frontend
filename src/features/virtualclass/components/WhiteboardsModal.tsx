import { useState } from "react";
import { getErrorMessage } from "@/api/client";
import type { Page } from "@/api/types";
import type { FileUrl, MyWhiteboard } from "@/api/whiteboards";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { openPdfTab } from "../whiteboard/openPdfTab";
import { useBoardPages } from "../whiteboard/useBoardPages";
import { WhiteboardLabel } from "../whiteboard/WhiteboardLabel";

/** The endpoints for whoever is looking: the learner, or a guardian for one of their learners. */
export interface WhiteboardSource {
  load: (page: number) => Promise<Page<MyWhiteboard>>;
  getPdfUrl: (whiteboardId: string) => Promise<FileUrl>;
}

/** The whiteboards a class's tutor has shared, to open as PDFs. */
export function WhiteboardsModal({
  title,
  source,
  onClose,
}: {
  title: string;
  source: WhiteboardSource;
  onClose: () => void;
}) {
  const boards = useBoardPages(source.load);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(board: MyWhiteboard) {
    setOpeningId(board.id);
    setError(null);
    try {
      await openPdfTab(() => source.getPdfUrl(board.id));
    } catch (err) {
      setError(getErrorMessage(err, "The whiteboard couldn't be opened."));
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <Modal open onClose={onClose} title={title} size="xl" fullScreenOnMobile>
      <div className="flex flex-col gap-4">
        {error && <Alert variant="error">{error}</Alert>}
        {boards.error ? (
          <ErrorState message={boards.error} onRetry={boards.reload} />
        ) : !boards.data ? (
          <Skeleton className="h-40" />
        ) : boards.data.content.length === 0 ? (
          <p className="text-sm text-slate-500">Your tutor hasn't shared any whiteboards yet.</p>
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
                    aria-label={`Open ${board.title}`}
                    loading={openingId === board.id}
                    disabled={openingId !== null}
                    onClick={() => void open(board)}
                  >
                    Open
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
