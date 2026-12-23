import type { ShapeKind } from "./boardModel";

export type Tool = "pen" | "highlighter" | "eraser" | "text" | "laser" | ShapeKind;

/** Ink is part of the saved board, so these are fixed values rather than theme colours. */
export const COLORS = [
  { name: "Black", value: "#0f172a" },
  { name: "Red", value: "#dc2626" },
  { name: "Orange", value: "#ea580c" },
  { name: "Yellow", value: "#facc15" },
  { name: "Green", value: "#16a34a" },
  { name: "Blue", value: "#2563eb" },
  { name: "Purple", value: "#9333ea" },
];
export const DEFAULT_COLOR = COLORS[0].value;
export const DEFAULT_HIGHLIGHTER_COLOR = COLORS[3].value;

/** Sizes are fractions of the page's width. */
export const THICKNESSES = [
  { name: "Thin", pen: 0.002, highlighter: 0.015, text: 0.025 },
  { name: "Medium", pen: 0.004, highlighter: 0.025, text: 0.04 },
  { name: "Thick", pen: 0.009, highlighter: 0.04, text: 0.06 },
];
export type Thickness = (typeof THICKNESSES)[number];
