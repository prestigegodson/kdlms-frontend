import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openPdf } from "./importPdf";

const { getDocument, workers } = vi.hoisted(() => ({
  getDocument: vi.fn(),
  workers: [] as { onerror?: () => void; terminate: () => void }[],
}));

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ getDocument, PDFWorker: class {} }));
vi.mock("pdfjs-dist/legacy/build/pdf.worker.mjs?worker", () => ({
  default: class {
    terminate = vi.fn();
    constructor() {
      workers.push(this);
    }
  },
}));

const file = () => new File(["x"], "sheet.pdf", { type: "application/pdf" });
const destroy = vi.fn(() => Promise.resolve());
let running: number;
let mostRunning: number;
const cleanup = vi.fn();

function stubPdf(width = 600, height = 800) {
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({
      width: width * scale,
      height: height * scale,
    }),
    render: () => {
      mostRunning = Math.max(mostRunning, ++running);
      return {
        promise: new Promise<void>((resolve) =>
          setTimeout(() => {
            running--;
            resolve();
          }),
        ),
      };
    },
    cleanup,
  };
  getDocument.mockReturnValue({
    promise: Promise.resolve({ numPages: 3, getPage: () => Promise.resolve(page) }),
    destroy,
  });
}

function failWith(name: string) {
  const promise = Promise.reject(Object.assign(new Error("no"), { name }));
  getDocument.mockReturnValue({ promise, destroy });
}

beforeEach(() => {
  running = mostRunning = 0;
  workers.length = 0;
  vi.clearAllMocks();
  vi.stubGlobal("OffscreenCanvas", class {});
  vi.stubGlobal(
    "CanvasRenderingContext2D",
    class {
      roundRect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) =>
    callback(new Blob(["jpeg"])),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("openPdf", () => {
  it("refuses a file over 10 MB without opening it", async () => {
    const big = file();
    Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });
    await expect(openPdf(big)).rejects.toThrow(/larger than 10 MB/);
    expect(getDocument).not.toHaveBeenCalled();
  });

  it("says so when the browser is too old", async () => {
    vi.stubGlobal("OffscreenCanvas", undefined);
    await expect(openPdf(file())).rejects.toThrow(/too old to open PDFs/);
    expect(workers).toHaveLength(0);
  });

  it.each([
    ["PasswordException", /password-protected/],
    ["InvalidPDFException", /damaged or isn't a PDF/],
  ])("explains %s and frees the worker", async (name, message) => {
    failWith(name);
    await expect(openPdf(file())).rejects.toThrow(message);
    expect(workers[0].terminate).toHaveBeenCalled();
  });

  it("fails rather than waits when the worker can't load", async () => {
    getDocument.mockReturnValue({ promise: new Promise(() => undefined), destroy });
    const opening = openPdf(file());
    await vi.waitFor(() => expect(getDocument).toHaveBeenCalled());
    workers[0].onerror?.();
    await expect(opening).rejects.toThrow(/couldn't be loaded/);
  });

  it("draws one page at a time, 1600 px on the longest side, and frees each", async () => {
    stubPdf();
    const pdf = await openPdf(file());
    const pages = await Promise.all([pdf.renderThumbnail(1), pdf.renderPage(2), pdf.renderPage(3)]);
    expect(pdf.pageCount).toBe(3);
    expect(mostRunning).toBe(1);
    expect(pages[1].aspect).toBeCloseTo(1600 / 1200);
    expect(cleanup).toHaveBeenCalledTimes(3);
    pdf.close();
    expect(destroy).toHaveBeenCalled();
    expect(workers[0].terminate).toHaveBeenCalled();
  });

  it("hides a failed script load from the page's reload handler", async () => {
    const reload = vi.fn();
    window.addEventListener("vite:preloadError", reload);
    vi.resetModules();
    vi.doMock("pdfjs-dist/legacy/build/pdf.mjs", () => {
      // What Vite does when a script is missing.
      window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
      throw new Error("404");
    });
    const fresh = await import("./importPdf");
    await expect(fresh.openPdf(file())).rejects.toThrow(/couldn't be loaded/);
    expect(reload).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("vite:preloadError"));
    expect(reload).toHaveBeenCalledTimes(1);
    window.removeEventListener("vite:preloadError", reload);
  });
});
