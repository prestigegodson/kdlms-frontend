import {
  ArrowUpRight,
  Circle,
  Eraser,
  Highlighter,
  type LucideIcon,
  Minus,
  Pen,
  Redo2,
  Square,
  Target,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";
import { COLORS, type Thickness, THICKNESSES, type Tool } from "./boardTools";

const TOOLS: { tool: Tool; label: string; icon: LucideIcon }[] = [
  { tool: "pen", label: "Pen", icon: Pen },
  { tool: "highlighter", label: "Highlighter", icon: Highlighter },
  { tool: "eraser", label: "Eraser", icon: Eraser },
  { tool: "text", label: "Text", icon: Type },
  { tool: "line", label: "Line", icon: Minus },
  { tool: "arrow", label: "Arrow", icon: ArrowUpRight },
  { tool: "rectangle", label: "Rectangle", icon: Square },
  { tool: "ellipse", label: "Ellipse", icon: Circle },
  { tool: "laser", label: "Laser pointer", icon: Target },
];

interface BoardToolbarProps {
  /** Only these. All of them when left out. */
  only?: readonly Tool[];
  tool: Tool;
  color: string;
  thickness: Thickness;
  onTool: (tool: Tool) => void;
  onColor: (color: string) => void;
  onThickness: (thickness: Thickness) => void;
  /** Left out for a student, who can't change what others drew. */
  history?: {
    canUndo: boolean;
    canRedo: boolean;
    canClear: boolean;
    onUndo: () => void;
    onRedo: () => void;
    onClear: () => void;
  };
  /** More buttons at the start, where they show without scrolling. */
  children?: ReactNode;
}

/** One row that scrolls sideways when it doesn't fit. */
export function BoardToolbar(props: BoardToolbarProps) {
  const { only, history } = props;
  return (
    <div
      role="toolbar"
      aria-label="Whiteboard tools"
      className="flex shrink-0 items-center overflow-x-auto border-b border-slate-200 bg-white p-1"
    >
      {props.children}
      {TOOLS.filter(({ tool }) => !only || only.includes(tool)).map(
        ({ tool, label, icon: Icon }) => (
          <ToolButton
            key={tool}
            label={label}
            pressed={props.tool === tool}
            onClick={() => props.onTool(tool)}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </ToolButton>
        ),
      )}
      <Divider />
      {COLORS.map(({ name, value }) => (
        <ToolButton
          key={value}
          label={name}
          pressed={props.color === value}
          onClick={() => props.onColor(value)}
        >
          <span
            className="h-6 w-6 rounded-full border border-slate-300"
            style={{ backgroundColor: value }}
          />
        </ToolButton>
      ))}
      <Divider />
      {THICKNESSES.map((thickness, index) => (
        <ToolButton
          key={thickness.name}
          label={thickness.name}
          pressed={props.thickness === thickness}
          onClick={() => props.onThickness(thickness)}
        >
          <span className={`w-6 rounded-full bg-current ${["h-0.5", "h-1", "h-2"][index]}`} />
        </ToolButton>
      ))}
      {history && (
        <>
          <Divider />
          <ToolButton label="Undo" disabled={!history.canUndo} onClick={history.onUndo}>
            <Undo2 className="h-5 w-5" aria-hidden="true" />
          </ToolButton>
          <ToolButton label="Redo" disabled={!history.canRedo} onClick={history.onRedo}>
            <Redo2 className="h-5 w-5" aria-hidden="true" />
          </ToolButton>
          <ToolButton label="Clear page" disabled={!history.canClear} onClick={history.onClear}>
            <Trash2 className="h-5 w-5" aria-hidden="true" />
          </ToolButton>
        </>
      )}
    </div>
  );
}

export function Divider() {
  return <span className="mx-1 h-6 w-px shrink-0 bg-slate-200" aria-hidden="true" />;
}

export function ToolButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-control disabled:opacity-40 ${
        pressed
          ? "bg-brand-100 text-brand-800 ring-2 ring-inset ring-brand-500"
          : "text-slate-700 hover:bg-slate-100"
      }`}
    >
      {children}
    </button>
  );
}
