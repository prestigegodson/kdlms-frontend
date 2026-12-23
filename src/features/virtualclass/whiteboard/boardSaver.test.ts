import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as filesApi from "@/api/files";
import * as whiteboardsApi from "@/api/whiteboards";
import type { Whiteboard } from "@/api/whiteboards";
import { directSession } from "../direct/testFakes";
import * as drafts from "./boardDrafts";
import { writeBoardFile } from "./boardFile";
import { addPage, createBoard } from "./boardModel";
import { BoardSaver, DRAFT_INTERVAL_MS } from "./boardSaver";
import { BoardSession } from "./boardSession";
import * as pdf from "./exportPdf";
import { linkedTransports } from "./linkedTransports";

vi.mock("@/api/files");
vi.mock("@/api/whiteboards", async () => ({
  ...(await vi.importActual<typeof import("@/api/whiteboards")>("@/api/whiteboards")),
  createWhiteboard: vi.fn(),
  updateWhiteboard: vi.fn(),
  shareWhiteboard: vi.fn(),
  downloadBoardFile: vi.fn(),
}));
vi.mock("./boardDrafts", async () => ({
  ...(await vi.importActual<typeof import("./boardDrafts")>("./boardDrafts")),
  loadDraft: vi.fn(),
  saveDraft: vi.fn(),
  deleteDraft: vi.fn(),
}));
vi.mock("./exportPdf");

const api = vi.mocked(whiteboardsApi);
const upload = vi.mocked(filesApi.uploadMediaFile);
const saved = (patch: Partial<Whiteboard> = {}): Whiteboard => ({
  id: "w1",
  classId: "c1",
  occurrenceId: "o1",
  title: "Fractions",
  pageCount: 2,
  createdAt: "2026-10-05T08:00:00Z",
  updatedAt: "2026-10-05T08:00:00Z",
  ...patch,
});

let session: BoardSession;
let saver: BoardSaver;
let stop: () => void;
const edit = () => session.change((board) => addPage(board, "blank"));
const settle = () => vi.advanceTimersByTimeAsync(0);

function start() {
  session = new BoardSession(linkedTransports().tutor, true);
  saver = new BoardSaver(session, directSession({ role: "CREATOR" }), "u1");
  stop = saver.start();
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  let files = 0;
  upload.mockImplementation(async (file) => ({
    fileId: `f${++files}`,
    fileName: file.name,
    contentType: file.type,
    sizeBytes: file.size,
  }));
  vi.mocked(pdf.exportPdf).mockResolvedValue(new Blob(["%PDF-"]));
  vi.mocked(drafts.loadDraft).mockResolvedValue(null);
  api.createWhiteboard.mockResolvedValue(saved());
  api.updateWhiteboard.mockResolvedValue(saved());
  api.shareWhiteboard.mockResolvedValue(saved({ sharedAt: "2026-10-05T08:30:00Z" }));
  start();
  await settle();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe("BoardSaver", () => {
  it("saves a new board, then updates it", async () => {
    expect(saver.getState().dirty).toBe(false);
    edit();
    expect(saver.getState().dirty).toBe(true);
    await saver.save(" Fractions: ₦ ");
    expect(api.createWhiteboard).toHaveBeenCalledWith("c1", {
      occurrenceId: "o1",
      title: "Fractions: ₦",
      files: { pageCount: 2, pdfFileId: "f1", boardFileId: "f2" },
    });
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual([
      "Fractions.pdf",
      "Fractions.kdwb",
    ]);
    expect(upload.mock.calls.every(([, options]) => options?.purpose === "WHITEBOARD")).toBe(true);
    expect(saver.getState()).toMatchObject({ dirty: false, saved: true, progress: null });

    edit();
    await saver.save("Fractions");
    expect(api.createWhiteboard).toHaveBeenCalledTimes(1);
    expect(api.updateWhiteboard).toHaveBeenCalledWith("c1", "w1", {
      title: "Fractions",
      files: { pageCount: 3, pdfFileId: "f3", boardFileId: "f4" },
    });
  });

  it("only renames when the drawing hasn't changed", async () => {
    edit();
    await saver.save("Fractions");
    await saver.save("Halves");
    expect(api.updateWhiteboard).toHaveBeenCalledWith("c1", "w1", {
      title: "Halves",
      files: undefined,
    });
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("stays unsaved when the board changes while it is being saved", async () => {
    edit();
    api.createWhiteboard.mockImplementation(async () => {
      edit();
      return saved();
    });
    await saver.save("Fractions");
    expect(saver.getState().dirty).toBe(true);
  });

  it("doesn't upload again when only the last step failed", async () => {
    edit();
    api.createWhiteboard.mockRejectedValueOnce(new ApiError(500, "Down"));
    await expect(saver.save("Fractions")).rejects.toThrow("Down");
    expect(saver.getState()).toMatchObject({ dirty: true, progress: null });
    await saver.save("Fractions");
    expect(upload).toHaveBeenCalledTimes(2);
    expect(saver.getState().dirty).toBe(false);
  });

  it("saves and shares, and shares only once", async () => {
    edit();
    await saver.save("Fractions", true);
    expect(api.shareWhiteboard).toHaveBeenCalledWith("c1", "w1");
    expect(saver.getState().shared).toBe(true);
    api.updateWhiteboard.mockResolvedValue(saved({ sharedAt: "2026-10-05T08:30:00Z" }));
    await saver.save("Fractions", true);
    expect(api.shareWhiteboard).toHaveBeenCalledTimes(1);
  });

  it("saves a new board when the saved one has been deleted", async () => {
    edit();
    await saver.save("Fractions");
    api.updateWhiteboard.mockRejectedValue(new ApiError(404, "Gone"));
    await saver.save("Fractions");
    expect(api.createWhiteboard).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["o1", "updates", 0],
    ["another", "keeps", 1],
  ])("opens a board from session %s and %s it", async (occurrenceId, _, created) => {
    const board = addPage(addPage(createBoard(), "lined"), "squared");
    api.downloadBoardFile.mockResolvedValue(
      await fakeSafe(writeBoardFile({ board, images: new Map() })),
    );
    edit();
    await fakeSafe(saver.open(saved({ occurrenceId })));
    expect(session.getState().board.pages).toEqual(board.pages);
    expect(saver.getState()).toMatchObject({ title: "Fractions", dirty: false });
    edit();
    await saver.save("Fractions");
    expect(api.createWhiteboard).toHaveBeenCalledTimes(created);
    expect(api.updateWhiteboard).toHaveBeenCalledTimes(1 - created);
  });

  it("leaves the board alone when the saved one is damaged", async () => {
    edit();
    const { board } = session.getState();
    api.downloadBoardFile.mockResolvedValue(new Blob(["nonsense"]));
    await expect(fakeSafe(saver.open(saved()))).rejects.toThrow("damaged");
    expect(session.getState().board).toBe(board);
    expect(saver.getState().dirty).toBe(true);
  });

  describe("drafts", () => {
    it("keeps one every few seconds while there are changes, and drops it once saved", async () => {
      edit();
      edit();
      await vi.advanceTimersByTimeAsync(DRAFT_INTERVAL_MS);
      expect(drafts.saveDraft).toHaveBeenCalledTimes(1);
      const [key, draft] = vi.mocked(drafts.saveDraft).mock.calls[0];
      expect(key).toBe("u1/o1");
      expect(draft.pages).toHaveLength(3);
      await vi.advanceTimersByTimeAsync(DRAFT_INTERVAL_MS * 3);
      expect(drafts.saveDraft).toHaveBeenCalledTimes(1);
      await saver.save("Fractions");
      await settle();
      expect(drafts.deleteDraft).toHaveBeenCalledWith("u1/o1");
    });

    it("offers one from an earlier visit, and never writes over it before an answer", async () => {
      stop();
      const { pages, currentPageId } = addPage(createBoard(), "lined");
      const draft = { pages, currentPageId, title: "Old", whiteboardId: "w1", savedAt: 1 };
      vi.mocked(drafts.loadDraft).mockResolvedValue({ draft, images: new Map() });
      start();
      await settle();
      edit();
      await vi.advanceTimersByTimeAsync(DRAFT_INTERVAL_MS * 2);
      expect(drafts.saveDraft).not.toHaveBeenCalled();

      saver.restoreDraft();
      expect(session.getState().board.pages).toBe(pages);
      expect(saver.getState()).toMatchObject({ title: "Old", dirty: true, draft: null });
      await saver.save("Old");
      expect(api.updateWhiteboard).toHaveBeenCalledWith("c1", "w1", expect.anything());
    });

    it("carries on when the browser can't keep them", async () => {
      vi.mocked(drafts.saveDraft).mockRejectedValue(new Error("Full"));
      edit();
      await vi.advanceTimersByTimeAsync(DRAFT_INTERVAL_MS);
      await saver.save("Fractions");
      expect(saver.getState().dirty).toBe(false);
    });
  });
});

/** FileReader answers on a timer, which is a fake one here. */
async function fakeSafe<T>(work: Promise<T>): Promise<T> {
  work.catch(() => undefined);
  await vi.advanceTimersByTimeAsync(100);
  return work;
}
