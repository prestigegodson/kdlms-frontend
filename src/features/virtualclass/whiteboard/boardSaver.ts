import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError, getErrorMessage } from "@/api/client";
import { uploadMediaFile } from "@/api/files";
import type { JoinView } from "@/api/liveSessions";
import {
  createWhiteboard,
  downloadBoardFile,
  shareWhiteboard,
  updateWhiteboard,
  type Whiteboard,
  WHITEBOARD_TITLE_MAX,
} from "@/api/whiteboards";
import { useAuthStore } from "@/stores/authStore";
import { deleteDraft, draftKey, loadDraft, saveDraft } from "./boardDrafts";
import { BOARD_FILE_TYPE, readBoardFile, writeBoardFile } from "./boardFile";
import { BoardFileError } from "./boardJpeg";
import type { BoardPage } from "./boardModel";
import type { BoardSession } from "./boardSession";
import { exportPdf } from "./exportPdf";

export const DRAFT_INTERVAL_MS = 5000;
/** How much of the progress bar making the PDF takes. The uploads share the rest. */
const PDF_SHARE = 0.4;

type Draft = NonNullable<Awaited<ReturnType<typeof loadDraft>>>;

export interface BoardSaverState {
  title: string;
  /** Whether the board has changes that aren't saved. */
  dirty: boolean;
  /** From 0 to 1 while saving. */
  progress: number | null;
  /** Whether the board in the call has been saved, and shared. */
  saved: boolean;
  shared: boolean;
  /** Left by an earlier visit to this session, until the tutor restores or discards it. */
  draft: Draft | null;
}

/**
 * Saves the tutor's board and opens saved ones. It lives outside React, so it carries on when the
 * call's screen goes. Saving again in one session updates the same saved board; one opened from
 * another session is saved as a new board, so that lesson's PDF stays as it was.
 */
export class BoardSaver {
  readonly classId: string;
  private readonly session: BoardSession;
  private readonly occurrenceId: string;
  private readonly draftKey: string;
  private readonly listeners = new Set<() => void>();
  private state: BoardSaverState;

  /** The board as last saved or opened. `null` when the board in the call was never either. */
  private savedPages: BoardPage[] | null;
  private whiteboardId: string | null = null;
  /** Files that reached the bucket. A retry uses them again. */
  private uploaded: { pages: BoardPage[]; pdfFileId?: string; boardFileId?: string } | null = null;

  private draftTimer: ReturnType<typeof setTimeout> | null = null;
  private draftedPages: BoardPage[] | null = null;
  private readonly draftedImages = new Set<string>();
  /** Draft work runs one after another, so an old save can't undo a later delete. */
  private lastDraftWork: Promise<unknown> = Promise.resolve();

  constructor(session: BoardSession, call: JoinView, userId: string) {
    this.session = session;
    this.classId = call.classId;
    this.occurrenceId = call.occurrenceId;
    this.draftKey = draftKey(userId, call.occurrenceId);
    this.savedPages = this.pages();
    this.state = {
      title: defaultTitle(call.className),
      dirty: false,
      progress: null,
      saved: false,
      shared: false,
      draft: null,
    };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): BoardSaverState => this.state;

  /** Watches the board for changes. Returns a function that stops. */
  start(): () => void {
    let current = true;
    void this.draftWork(() => loadDraft(this.draftKey)).then((draft) => {
      if (current && draft) this.update({ draft });
    });
    const stop = this.session.subscribe(() => this.onBoardChange());
    return () => {
      current = false;
      stop();
      this.stopDraftTimer();
    };
  }

  /** Throws when it fails, with the board still unsaved. Use `saveErrorMessage` for the reason. */
  async save(title: string, share = false): Promise<void> {
    if (this.state.progress !== null) return;
    this.update({ title: title.trim(), progress: 0 });
    try {
      const saved = await this.store();
      if (share && !saved.sharedAt) {
        await shareWhiteboard(this.classId, saved.id);
        this.update({ shared: true });
      }
    } finally {
      this.update({ progress: null });
      this.onBoardChange();
    }
  }

  private async store(): Promise<Whiteboard> {
    const { board, images } = this.session.getState();
    const { pages } = board;
    const { title } = this.state;
    let files;
    if (this.whiteboardId === null || pages !== this.savedPages) {
      if (this.uploaded?.pages !== pages) this.uploaded = { pages };
      const { uploaded } = this;
      const name = fileName(title);
      if (!uploaded.pdfFileId) {
        const pdf = await exportPdf(pages, images, (done) => this.progress(done * PDF_SHARE));
        uploaded.pdfFileId = await this.upload(pdf, `${name}.pdf`, "application/pdf", 0);
      }
      if (!uploaded.boardFileId) {
        const file = await writeBoardFile({ board, images });
        uploaded.boardFileId = await this.upload(file, `${name}.kdwb`, BOARD_FILE_TYPE, 1);
      }
      const { pdfFileId, boardFileId } = uploaded;
      files = { pageCount: pages.length, pdfFileId, boardFileId };
    }
    const saved =
      this.whiteboardId === null
        ? await createWhiteboard(this.classId, {
            occurrenceId: this.occurrenceId,
            title,
            files: files!,
          })
        : await updateWhiteboard(this.classId, this.whiteboardId, { title, files }).catch(
            (error: unknown) => {
              if (error instanceof ApiError && error.status === 404) return null;
              throw error;
            },
          );
    if (!saved) {
      // Deleted from the class page since: save it as a new one.
      this.whiteboardId = null;
      return this.store();
    }
    this.whiteboardId = saved.id;
    this.savedPages = pages;
    this.uploaded = null;
    this.update({ saved: true, shared: Boolean(saved.sharedAt) });
    return saved;
  }

  private async upload(blob: Blob, name: string, type: string, place: 0 | 1): Promise<string> {
    const share = (1 - PDF_SHARE) / 2;
    const { fileId } = await uploadMediaFile(new File([blob], name, { type }), {
      purpose: "WHITEBOARD",
      onProgress: (done) => this.progress(PDF_SHARE + (place + done) * share),
    });
    return fileId;
  }

  /** Puts a saved board in place of the one in the call. */
  async open(whiteboard: Whiteboard): Promise<void> {
    const file = await downloadBoardFile(this.classId, whiteboard.id);
    const { board, images } = await readBoardFile(file);
    const sameSession = whiteboard.occurrenceId === this.occurrenceId;
    this.whiteboardId = sameSession ? whiteboard.id : null;
    this.savedPages = board.pages;
    this.update({
      title: whiteboard.title,
      saved: sameSession,
      shared: sameSession && Boolean(whiteboard.sharedAt),
    });
    this.session.replace(board, images);
  }

  restoreDraft() {
    const found = this.state.draft;
    if (!found) return;
    const { pages, currentPageId, title, whiteboardId } = found.draft;
    this.whiteboardId = whiteboardId;
    this.savedPages = null;
    this.draftedPages = pages;
    found.images.forEach((_, pageId) => this.draftedImages.add(pageId));
    this.update({ draft: null, title, saved: whiteboardId !== null });
    this.session.replace({ pages, currentPageId, undo: [], redo: [] }, found.images);
  }

  discardDraft() {
    this.update({ draft: null });
    this.dropDraft();
    this.onBoardChange();
  }

  private pages() {
    return this.session.getState().board.pages;
  }

  private onBoardChange() {
    const dirty = this.pages() !== this.savedPages;
    if (dirty !== this.state.dirty) this.update({ dirty });
    // A draft from an earlier visit isn't written over before the tutor has decided about it.
    if (this.state.draft) return;
    if (!dirty) {
      this.stopDraftTimer();
      if (this.draftedPages) this.dropDraft();
    } else if (this.pages() !== this.draftedPages) {
      this.draftTimer ??= setTimeout(() => this.writeDraft(), DRAFT_INTERVAL_MS);
    }
  }

  private writeDraft() {
    this.draftTimer = null;
    const { board, images } = this.session.getState();
    const { pages, currentPageId } = board;
    const { title } = this.state;
    const { whiteboardId } = this;
    this.draftedPages = pages;
    const draft = { pages, currentPageId, title, whiteboardId, savedAt: Date.now() };
    void this.draftWork(() => saveDraft(this.draftKey, draft, images, this.draftedImages));
  }

  private dropDraft() {
    this.draftedPages = null;
    void this.draftWork(async () => {
      this.draftedImages.clear();
      await deleteDraft(this.draftKey);
    });
  }

  private stopDraftTimer() {
    if (this.draftTimer !== null) clearTimeout(this.draftTimer);
    this.draftTimer = null;
  }

  /** Drafts are an extra: without storage for them, the call carries on. */
  private draftWork<T>(work: () => Promise<T>): Promise<T | null> {
    const next = this.lastDraftWork.then(work).catch(() => null);
    this.lastDraftWork = next;
    return next;
  }

  private progress(progress: number) {
    this.update({ progress });
  }

  private update(patch: Partial<BoardSaverState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}

/** Saves the tutor's board for as long as the call's component is mounted. */
export function useBoardSaver(board: BoardSession, call: JoinView): BoardSaver {
  const userId = useAuthStore((state) => state.user?.id ?? "");
  const [saver] = useState(() => new BoardSaver(board, call, userId));
  useEffect(() => (board.isTutor ? saver.start() : undefined), [board, saver]);
  return saver;
}

export function useSaverState(saver: BoardSaver): BoardSaverState {
  return useSyncExternalStore(saver.subscribe, saver.getState);
}

export function saveErrorMessage(error: unknown): string {
  return error instanceof BoardFileError
    ? error.message
    : getErrorMessage(error, "The whiteboard couldn't be saved. Check your connection.");
}

function defaultTitle(className: string): string {
  const date = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const suffix = ` – ${date}`;
  return className.slice(0, WHITEBOARD_TITLE_MAX - suffix.length) + suffix;
}

/** What a download is called. Plain letters only, as it is sent in an HTTP header. */
function fileName(title: string): string {
  const plain = title
    .replace(/[^\w -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.slice(0, 100) || "Whiteboard";
}
