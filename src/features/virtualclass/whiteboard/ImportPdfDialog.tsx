import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { type ImportedPage, ImportPdfError, type OpenedPdf, openPdf } from "./importPdf";

interface ImportPdfDialogProps {
  file: File;
  /** How many more pages the board can take. */
  room: number;
  onAdd: (pages: ImportedPage[]) => void;
  onClose: () => void;
}

/** Lets the tutor choose which pages of a PDF go on the board. */
export function ImportPdfDialog({ file, room, onAdd, onClose }: ImportPdfDialogProps) {
  const pdfRef = useRef<OpenedPdf | null>(null);
  /** Set once pages are being added, so thumbnails stop taking turns with them. */
  const addingRef = useRef(false);
  const [pageCount, setPageCount] = useState(0);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  /** How many pages are ready, while adding. */
  const [added, setAdded] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let closed = false;
    const urls: string[] = [];

    async function load() {
      const pdf = await openPdf(file);
      if (closed) {
        pdf.close();
        return;
      }
      pdfRef.current = pdf;
      setPageCount(pdf.pageCount);
      for (let number = 1; number <= pdf.pageCount; number++) {
        if (closed || addingRef.current) return;
        // Without a thumbnail, the page still shows its number.
        const thumbnail = await pdf.renderThumbnail(number).catch(() => null);
        if (closed) return;
        if (!thumbnail) continue;
        const url = URL.createObjectURL(thumbnail.image);
        urls.push(url);
        setThumbnails((current) => ({ ...current, [number]: url }));
      }
    }

    load().catch((failure: unknown) => {
      if (!closed) setError(messageOf(failure, `"${file.name}" couldn't be opened.`));
    });
    return () => {
      closed = true;
      pdfRef.current?.close();
      pdfRef.current = null;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [file]);

  const selectable = Math.min(pageCount, room);
  const adding = added !== null;

  function toggle(number: number) {
    setSelected((current) =>
      current.includes(number)
        ? current.filter((other) => other !== number)
        : [...current, number].sort((a, b) => a - b),
    );
  }

  async function add() {
    const pdf = pdfRef.current;
    if (!pdf) return;
    addingRef.current = true;
    setError(null);
    const pages: ImportedPage[] = [];
    for (const number of selected) {
      setAdded(pages.length);
      try {
        pages.push(await pdf.renderPage(number));
      } catch (failure) {
        if (pdfRef.current !== pdf) return;
        setAdded(null);
        setError(messageOf(failure, `Page ${number} couldn't be added. Try without it.`));
        return;
      }
      // Closed while the page was being drawn.
      if (pdfRef.current !== pdf) return;
    }
    onAdd(pages);
    onClose();
  }

  return (
    <Modal open onClose={onClose} title="Add PDF pages" size="xl" fullScreenOnMobile>
      {error && (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      )}
      {pageCount === 0 && !error && (
        <p className="flex items-center gap-2 py-8 text-sm text-slate-600">
          <Spinner /> Opening {file.name}…
        </p>
      )}
      {pageCount > 0 && (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between">
            <p className="mr-2 text-sm text-slate-600">
              {pageCount > room
                ? `You can add ${room} more ${room === 1 ? "page" : "pages"} to this board.`
                : "Choose the pages to add."}
            </p>
            <Button
              variant="ghost"
              size="sm"
              disabled={adding}
              onClick={() =>
                setSelected(
                  selected.length > 0
                    ? []
                    : Array.from({ length: selectable }, (_, index) => index + 1),
                )
              }
            >
              {selected.length > 0
                ? "Clear"
                : selectable < pageCount
                  ? `Select first ${selectable}`
                  : "Select all"}
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => {
              const chosen = selected.includes(number);
              return (
                <button
                  key={number}
                  type="button"
                  aria-label={`Page ${number}`}
                  aria-pressed={chosen}
                  disabled={adding || (!chosen && selected.length >= room)}
                  onClick={() => toggle(number)}
                  className={`relative flex h-36 touch-manipulation items-center justify-center overflow-hidden rounded-control border bg-slate-100 p-1 disabled:opacity-50 ${
                    chosen ? "border-brand-500 ring-2 ring-brand-500" : "border-slate-300"
                  }`}
                >
                  {thumbnails[number] && (
                    <img src={thumbnails[number]} alt="" className="max-h-full max-w-full" />
                  )}
                  <span className="absolute bottom-1 left-1 rounded bg-slate-900/80 px-1.5 text-xs font-medium text-white">
                    {number}
                  </span>
                  {chosen && (
                    <span className="absolute right-1 top-1 rounded-full bg-brand-500 p-0.5 text-white">
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
      <div
        data-sheet-dock
        className="sticky -bottom-6 -mx-6 -mb-6 mt-4 flex justify-end border-t border-slate-200 bg-white px-6 py-4 mobile:bottom-0 mobile:mb-0 mobile:mt-auto"
      >
        <Button variant="secondary" className="mr-2" onClick={onClose}>
          Cancel
        </Button>
        <Button loading={adding} disabled={selected.length === 0} onClick={() => void add()}>
          {adding
            ? `Adding ${added + 1} of ${selected.length}…`
            : selected.length === 0
              ? "Add pages"
              : `Add ${selected.length} ${selected.length === 1 ? "page" : "pages"}`}
        </Button>
      </div>
    </Modal>
  );
}

function messageOf(failure: unknown, fallback: string): string {
  return failure instanceof ImportPdfError ? failure.message : fallback;
}
