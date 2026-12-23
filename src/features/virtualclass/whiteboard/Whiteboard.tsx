import { useMemo, useState } from "react";
import { BoardCanvas } from "./BoardCanvas";
import { DraftPrompt, SaveTools } from "./BoardSaving";
import { type BoardSaver, useSaverState } from "./boardSaver";
import {
  addItem,
  addPage,
  clearPage,
  currentPage,
  deletePage,
  goToPage,
  redo,
  removeItems,
  undo,
} from "./boardModel";
import { type BoardSession, useBoardState, withOwnDrawing } from "./boardSession";
import { BoardToolbar } from "./BoardToolbar";
import { DEFAULT_COLOR, DEFAULT_HIGHLIGHTER_COLOR, THICKNESSES, type Tool } from "./boardTools";
import { DrawingPermissions } from "./DrawingPermissions";
import { PageStrip } from "./PageStrip";

const STUDENT_TOOLS = ["pen", "highlighter", "eraser"] as const;

interface WhiteboardProps {
  session: BoardSession;
  /** Lets the tutor save the board. */
  saver?: BoardSaver;
}

/** The whiteboard, filling its container. */
export function Whiteboard({ session, saver }: WhiteboardProps) {
  if (!session.isTutor) return <StudentBoard session={session} />;
  return saver ? <SavedBoard session={session} saver={saver} /> : <TutorBoard session={session} />;
}

function SavedBoard({ session, saver }: Required<WhiteboardProps>) {
  const { draft } = useSaverState(saver);
  return draft ? <DraftPrompt saver={saver} /> : <TutorBoard session={session} saver={saver} />;
}

/** The chosen tool, with what the toolbar needs to change it. */
function useTool() {
  const [tool, setTool] = useState<Tool>("pen");
  const [penColor, setPenColor] = useState(DEFAULT_COLOR);
  const [highlighterColor, setHighlighterColor] = useState(DEFAULT_HIGHLIGHTER_COLOR);
  const [thickness, setThickness] = useState(THICKNESSES[1]);
  const highlighting = tool === "highlighter";
  const chosen = { tool, color: highlighting ? highlighterColor : penColor, thickness };
  const toolbar = {
    ...chosen,
    onTool: setTool,
    onColor: highlighting ? setHighlighterColor : setPenColor,
    onThickness: setThickness,
  };
  return { chosen, toolbar };
}

function TutorBoard({ session, saver }: WhiteboardProps) {
  const { board, images, live } = useBoardState(session);
  const { chosen, toolbar } = useTool();
  const page = currentPage(board);

  return (
    <div className="flex h-full w-full flex-col">
      <BoardToolbar
        {...toolbar}
        history={{
          canUndo: board.undo.length > 0,
          canRedo: board.redo.length > 0,
          canClear: page.items.length > 0,
          onUndo: () => session.change(undo),
          onRedo: () => session.change(redo),
          onClear: () => session.change((current) => clearPage(current, page.id)),
        }}
      >
        {saver && <SaveTools saver={saver} />}
        <DrawingPermissions session={session} />
      </BoardToolbar>
      <div className="min-h-0 flex-1">
        <BoardCanvas
          key={page.id}
          page={page}
          image={images.get(page.id)}
          {...chosen}
          live={live}
          onAdd={(item) => session.change((current) => addItem(current, page.id, item))}
          onErase={(itemIds) => session.change((current) => removeItems(current, page.id, itemIds))}
          onLive={(live) => session.setLive(live)}
        />
      </div>
      <PageStrip
        pages={board.pages}
        currentPageId={page.id}
        onGoTo={(pageId) => session.change((current) => goToPage(current, pageId))}
        onAdd={(background) => session.change((current) => addPage(current, background))}
        onImport={(pages) => session.addImages(pages)}
        onDelete={(pageId) => session.change((current) => deletePage(current, pageId))}
      />
    </div>
  );
}

/** Follows the tutor's page and everyone's drawing. Zooming is the student's own. */
function StudentBoard({ session }: { session: BoardSession }) {
  const { board, images, live, canDraw, own } = useBoardState(session);
  const { chosen, toolbar } = useTool();
  const tutorPage = currentPage(board);
  const page = useMemo(() => withOwnDrawing(tutorPage, own), [tutorPage, own]);
  return (
    <div className="flex h-full w-full flex-col">
      {canDraw && <BoardToolbar {...toolbar} only={STUDENT_TOOLS} />}
      <div className="min-h-0 flex-1">
        <BoardCanvas
          key={page.id}
          page={page}
          image={images.get(page.id)}
          live={live}
          {...(canDraw ? chosen : undefined)}
          erasable={own.ids}
          onAdd={(item) => {
            if (item.type === "stroke") session.addOwn(page.id, item);
          }}
          onErase={(itemIds) => session.eraseOwn(page.id, itemIds)}
          onLive={(drawing) => session.setLive(drawing)}
        />
      </div>
      <p className="shrink-0 border-t border-slate-200 bg-white p-1 text-center text-xs text-slate-600">
        Page {board.pages.indexOf(tutorPage) + 1} of {board.pages.length}
        {canDraw && " · You can draw"}
      </p>
    </div>
  );
}
