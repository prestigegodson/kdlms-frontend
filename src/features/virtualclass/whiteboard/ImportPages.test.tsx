import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compressImage } from "@/utils/compressImage";
import { ImportImagesDialog } from "./ImportImagesDialog";
import { type ImportedPage, ImportPdfError, openPdf } from "./importPdf";
import { ImportPdfDialog } from "./ImportPdfDialog";

vi.mock("./importPdf", async () => ({
  ...(await vi.importActual<typeof import("./importPdf")>("./importPdf")),
  openPdf: vi.fn(),
}));
vi.mock("pdfjs-dist/legacy/build/pdf.worker.mjs?worker", () => ({ default: class {} }));
vi.mock("@/utils/compressImage", () => ({
  compressImage: vi.fn(),
  loadImage: () => Promise.resolve({ width: 200, height: 100 }),
  canvasToJpeg: vi.fn(),
}));

const pdfFile = new File(["x"], "sheet.pdf");
const pageOf = (number: number): ImportedPage => ({
  image: new Blob([`${number}`]),
  aspect: number,
});
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const onAdd = vi.fn();
const onClose = vi.fn();
const close = vi.fn();
const renderPage = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  renderPage.mockImplementation((number: number) => Promise.resolve(pageOf(number)));
  vi.mocked(openPdf).mockResolvedValue({
    pageCount: 4,
    renderThumbnail: (number) => Promise.resolve(pageOf(number)),
    renderPage,
    close,
  });
});

const renderPdf = (room: number) =>
  render(<ImportPdfDialog file={pdfFile} room={room} onAdd={onAdd} onClose={onClose} />);

describe("ImportPdfDialog", () => {
  it("adds the chosen pages in page order", async () => {
    const user = userEvent.setup();
    renderPdf(10);
    await user.click(await screen.findByRole("button", { name: "Page 3" }));
    await user.click(button("Page 1"));
    await user.click(button("Add 2 pages"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onAdd.mock.calls[0][0].map((page: ImportedPage) => page.aspect)).toEqual([1, 3]);
  });

  it("doesn't let more pages be chosen than fit", async () => {
    const user = userEvent.setup();
    renderPdf(2);
    await user.click(await screen.findByRole("button", { name: "Select first 2" }));
    expect(screen.getByText("You can add 2 more pages to this board.")).toBeInTheDocument();
    expect(button("Page 3")).toBeDisabled();
    await user.click(button("Page 1"));
    expect(button("Page 3")).toBeEnabled();
  });

  it("adds nothing when closed part-way, and frees the PDF", async () => {
    const user = userEvent.setup();
    let finishPage: (page: ImportedPage) => void = () => undefined;
    renderPage.mockReturnValue(new Promise((resolve) => (finishPage = resolve)));
    const { unmount } = renderPdf(10);
    await user.click(await screen.findByRole("button", { name: "Page 1" }));
    await user.click(button("Add 1 page"));
    expect(button(/Adding 1 of 1/)).toBeDisabled();
    unmount();
    finishPage(pageOf(1));
    await Promise.resolve();
    expect(close).toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("names a page that fails, and keeps the choice", async () => {
    const user = userEvent.setup();
    renderPage.mockRejectedValue(new Error("bad page"));
    renderPdf(10);
    await user.click(await screen.findByRole("button", { name: "Page 2" }));
    await user.click(button("Add 1 page"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Page 2 couldn't be added");
    expect(button("Page 2")).toHaveAttribute("aria-pressed", "true");
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("shows why a PDF can't be opened", async () => {
    vi.mocked(openPdf).mockRejectedValue(new ImportPdfError("It is password-protected."));
    renderPdf(10);
    expect(await screen.findByRole("alert")).toHaveTextContent("It is password-protected.");
    expect(button("Add pages")).toBeDisabled();
  });
});

describe("ImportImagesDialog", () => {
  const good = new File(["a"], "good.png");
  const bad = new File(["b"], "bad.heic");
  const renderImages = (files: File[], room: number) =>
    render(<ImportImagesDialog files={files} room={room} onAdd={onAdd} onClose={onClose} />);

  beforeEach(() => {
    vi.mocked(compressImage).mockImplementation((file) =>
      file === bad ? Promise.reject(new Error("no")) : Promise.resolve(file),
    );
  });

  it("adds the images and closes", async () => {
    renderImages([good, good], 5);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onAdd).toHaveBeenCalledWith([
      { image: good, aspect: 0.5 },
      { image: good, aspect: 0.5 },
    ]);
  });

  it("adds the good images and names the bad one, without mentioning receipts", async () => {
    renderImages([bad, good], 5);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`"bad.heic" couldn't be opened. Try a JPEG or PNG image.`);
    expect(onAdd).toHaveBeenCalledWith([{ image: good, aspect: 0.5 }]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("adds what fits, and says so", async () => {
    renderImages([good, good, good], 1);
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the first 1 of 3 images fit");
    expect(onAdd.mock.calls[0][0]).toHaveLength(1);
  });
});
