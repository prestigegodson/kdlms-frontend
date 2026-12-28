import { ChevronsDownUp, ChevronsUpDown, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import "@/features/reporting/components/designer/designerFonts.css";
import { RowShell } from "@/features/reporting/components/designer/RowShell";
import type { PageStyle } from "@/features/reporting/components/designer/layout";
import type { LayoutEditor } from "@/features/reporting/components/designer/useLayoutEditor";

/**
 * The designer's A4-proportioned canvas - deliberately the same 794px/shadow
 * treatment as `ReportPreviewFrame`, so this and the real preview visually
 * agree even though only the preview is authoritative (see this feature's
 * module comment). Clicking the page background (not a row/element) selects
 * the page itself, surfacing page-level settings in `InspectorPanel`.
 */
export function DesignerCanvas({ editor }: { editor: LayoutEditor }) {
  /**
   * Which rows are collapsed to a one-line summary, so a long canvas is
   * easier to navigate and reach with a drag. View-only and deliberately
   * local state, not part of `LayoutEditor` - it must never enter
   * `ReportLayout`, reach `layout_json`, or push an undo entry.
   */
  const [collapsedRowIds, setCollapsedRowIds] = useState<ReadonlySet<string>>(new Set());

  function toggleRowCollapsed(rowId: string) {
    setCollapsedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  }

  return (
    <div className="flex justify-center overflow-x-auto overscroll-x-contain rounded-panel bg-slate-100 p-4 sm:p-8">
      <div
        onClick={() => editor.setSelection({ type: "page" })}
        className="theme-light relative w-full max-w-[794px] shrink-0 space-y-3 bg-white shadow-lg"
        style={{
          padding: `${editor.layout.page.paddingPx}px`,
          fontFamily: editor.layout.page.fontFamily,
          fontSize: `${editor.layout.page.fontSizePx}px`,
          color: editor.layout.page.color,
          minHeight: "1122px", // 794 * (297/210) - true A4 aspect at this width.
          // With border-box sizing, minHeight(1122) + padding(paddingPx, both sides) gives exactly
          // the same per-page row budget the PDF now uses (LayoutHtmlEmitter emits the page inset
          // as the @page rule's own margin, not as this div's padding) - a real match, not a
          // coincidence, since both moved to that model together.
        }}
      >
        {editor.layout.rows.map((row, index) => (
          <RowShell
            key={row.id}
            row={row}
            index={index}
            rowCount={editor.layout.rows.length}
            editor={editor}
            collapsed={collapsedRowIds.has(row.id)}
            onToggleCollapse={() => toggleRowCollapsed(row.id)}
          />
        ))}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={(event) => {
              event.stopPropagation();
              editor.addRow();
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Add row
          </Button>
          {editor.layout.rows.length > 1 && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  setCollapsedRowIds(new Set(editor.layout.rows.map((row) => row.id)));
                }}
              >
                <ChevronsDownUp className="h-4 w-4" aria-hidden="true" /> Collapse all
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  setCollapsedRowIds(new Set());
                }}
              >
                <ChevronsUpDown className="h-4 w-4" aria-hidden="true" /> Expand all
              </Button>
            </>
          )}
        </div>
        {editor.layout.page.frame && <PageFrameOverlay page={editor.layout.page} />}
      </div>
    </div>
  );
}

/**
 * The page border, drawn where the PDF draws it: inset by whatever page
 * padding is left after the border and its gap (mirrors backend
 * `LayoutHtmlEmitter#framedPageCss`). Purely decorative - it never takes
 * clicks, so the rows beneath stay selectable.
 */
function PageFrameOverlay({ page }: { page: PageStyle }) {
  const frame = page.frame;
  if (!frame) return null;
  const insetPx = Math.max(0, page.paddingPx - frame.widthPx - (frame.gapPx ?? 0));
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute"
      // top/right/bottom/left, not `inset` (Chrome 87+), for the browserslist floor; marginTop:0 undoes the parent's space-y.
      style={{
        top: insetPx,
        right: insetPx,
        bottom: insetPx,
        left: insetPx,
        border: `${frame.widthPx}px ${frame.style} ${frame.color}`,
        marginTop: 0,
      }}
    />
  );
}
