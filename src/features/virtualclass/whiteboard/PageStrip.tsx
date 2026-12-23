import { FileText, Grid3x3, ImagePlus, Plus, Rows3, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { type BoardPage, MAX_PAGES, type PageBackground } from "./boardModel";
import { ImportImagesDialog } from "./ImportImagesDialog";
import type { ImportedPage } from "./importPdf";
import { ImportPdfDialog } from "./ImportPdfDialog";

const BACKGROUNDS = [
  { background: "blank", label: "Add blank page", icon: Square },
  { background: "lined", label: "Add lined page", icon: Rows3 },
  { background: "squared", label: "Add squared page", icon: Grid3x3 },
] as const;

interface PageStripProps {
  pages: BoardPage[];
  currentPageId: string;
  onGoTo: (pageId: string) => void;
  onAdd: (background: PageBackground) => void;
  onImport: (pages: ImportedPage[]) => void;
  onDelete: (pageId: string) => void;
}

export function PageStrip({
  pages,
  currentPageId,
  onGoTo,
  onAdd,
  onImport,
  onDelete,
}: PageStripProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [images, setImages] = useState<File[] | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imagesInputRef = useRef<HTMLInputElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);
  const full = pages.length >= MAX_PAGES;
  const number = (pageId: string) => pages.findIndex((page) => page.id === pageId) + 1;

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [currentPageId]);

  return (
    <nav
      aria-label="Whiteboard pages"
      className="flex shrink-0 items-center mobile:flex-wrap mobile:justify-end border-t border-slate-200 bg-white p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex min-w-0 flex-1 overflow-x-auto mobile:w-full mobile:flex-none">
        {pages.map((page, index) => {
          const current = page.id === currentPageId;
          return (
            <button
              key={page.id}
              ref={current ? currentRef : undefined}
              type="button"
              aria-label={`Page ${index + 1}`}
              aria-current={current ? "page" : undefined}
              onClick={() => onGoTo(page.id)}
              className={`mr-1 h-11 min-w-11 shrink-0 touch-manipulation rounded-control border px-2 text-sm font-medium ${
                current
                  ? "border-brand-500 bg-brand-100 text-brand-800"
                  : "border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      {full && <span className="shrink-0 px-2 text-xs text-slate-600">{MAX_PAGES} page limit</span>}
      <Plus className="ml-1 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
      {BACKGROUNDS.map(({ background, label, icon: Icon }) => (
        <button
          key={background}
          type="button"
          aria-label={label}
          title={label}
          disabled={full}
          onClick={() => onAdd(background)}
          className={ICON_BUTTON}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </button>
      ))}
      <button
        type="button"
        aria-label="Add PDF"
        title="Add PDF"
        disabled={full}
        onClick={() => pdfInputRef.current?.click()}
        className={ICON_BUTTON}
      >
        <FileText className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Add images"
        title="Add images"
        disabled={full}
        onClick={() => imagesInputRef.current?.click()}
        className={ICON_BUTTON}
      >
        <ImagePlus className="h-5 w-5" aria-hidden="true" />
      </button>
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        data-testid="whiteboard-pdf-input"
        onChange={(event) => {
          setPdf(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
      />
      <input
        ref={imagesInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        data-testid="whiteboard-images-input"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length > 0) setImages(files);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        aria-label="Delete page"
        title="Delete page"
        disabled={pages.length === 1}
        onClick={() => setDeletingId(currentPageId)}
        className={ICON_BUTTON}
      >
        <Trash2 className="h-5 w-5" aria-hidden="true" />
      </button>
      {pdf && (
        <ImportPdfDialog
          file={pdf}
          room={MAX_PAGES - pages.length}
          onAdd={onImport}
          onClose={() => setPdf(null)}
        />
      )}
      {images && (
        <ImportImagesDialog
          files={images}
          room={MAX_PAGES - pages.length}
          onAdd={onImport}
          onClose={() => setImages(null)}
        />
      )}
      {deletingId !== null && (
        <ConfirmDialog
          title={`Delete page ${number(deletingId)}?`}
          message="Everything on this page will be lost. This can't be undone."
          confirmLabel="Delete page"
          variant="danger"
          onConfirm={async () => {
            onDelete(deletingId);
            setDeletingId(null);
          }}
          onClose={() => setDeletingId(null)}
        />
      )}
    </nav>
  );
}

const ICON_BUTTON =
  "flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-control text-slate-700 hover:bg-slate-100 disabled:opacity-40";
