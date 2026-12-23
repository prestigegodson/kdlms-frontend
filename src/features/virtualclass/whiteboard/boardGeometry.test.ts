import { describe, expect, it } from "vitest";
import {
  clampToPage,
  clampView,
  fitView,
  hitsItem,
  MAX_ZOOM,
  toPage,
  toScreen,
  wrapText,
  zoomAround,
} from "./boardGeometry";
import type { ShapeItem, ShapeKind } from "./boardModel";

const shape = (kind: ShapeKind): ShapeItem => ({
  id: "s",
  type: "shape",
  shape: kind,
  color: "#000000",
  width: 0.01,
  from: { x: 0.2, y: 0.2 },
  to: { x: 0.6, y: 0.4 },
});

describe("views", () => {
  it("fits the page inside the canvas", () => {
    expect(fitView({ width: 1000, height: 600 }, 0.75)).toEqual({ scale: 800, x: 100, y: 0 });
    expect(fitView({ width: 400, height: 600 }, 0.75)).toEqual({ scale: 400, x: 0, y: 150 });
  });

  it("converts to the page and back at any size and zoom", () => {
    for (const size of [
      { width: 360, height: 500 },
      { width: 1600, height: 900 },
    ]) {
      const fit = fitView(size, 0.75);
      const middle = { x: size.width / 2, y: size.height / 2 };
      for (const view of [fit, zoomAround(fit, middle, middle, 3, size, 0.75)]) {
        const back = toPage(view, toScreen(view, { x: 0.3, y: 0.5 }));
        expect(back.x).toBeCloseTo(0.3);
        expect(back.y).toBeCloseTo(0.5);
      }
    }
  });

  it("keeps the point under the fingers in place while zooming", () => {
    const size = { width: 800, height: 600 };
    const view = fitView(size, 0.75);
    const at = { x: 300, y: 250 };
    const zoomed = zoomAround(view, at, at, 2, size, 0.75);
    expect(zoomed.scale).toBe(1600);
    expect(toPage(zoomed, at).x).toBeCloseTo(toPage(view, at).x);
    expect(toPage(zoomed, at).y).toBeCloseTo(toPage(view, at).y);
  });

  it("limits zoom and stops the page being dragged away", () => {
    const size = { width: 800, height: 600 };
    const fit = fitView(size, 0.75);
    expect(zoomAround(fit, { x: 0, y: 0 }, { x: 0, y: 0 }, 0.1, size, 0.75)).toEqual(fit);
    expect(clampView({ scale: 1e6, x: 0, y: 0 }, size, 0.75).scale).toBe(800 * MAX_ZOOM);
    expect(clampView({ scale: 1600, x: 500, y: -5000 }, size, 0.75)).toEqual({
      scale: 1600,
      x: 0,
      y: -600,
    });
  });

  it("keeps points on the page", () => {
    expect(clampToPage({ x: -1, y: 2 }, 0.75)).toEqual({ x: 0, y: 0.75 });
  });
});

describe("hitsItem", () => {
  it("hits a stroke along its length, and a single dot", () => {
    const stroke = {
      id: "p",
      type: "stroke" as const,
      highlighter: false,
      color: "#000000",
      width: 0.01,
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.9, y: 0.1 },
      ],
    };
    expect(hitsItem(stroke, { x: 0.5, y: 0.11 }, 0.01)).toBe(true);
    expect(hitsItem(stroke, { x: 0.5, y: 0.2 }, 0.01)).toBe(false);
    const dot = { ...stroke, points: [{ x: 0.1, y: 0.1 }] };
    expect(hitsItem(dot, { x: 0.105, y: 0.1 }, 0.01)).toBe(true);
    expect(hitsItem(dot, { x: 0.5, y: 0.1 }, 0.01)).toBe(false);
  });

  it.each(["line", "arrow"] as const)("hits a %s along its length", (kind) => {
    expect(hitsItem(shape(kind), { x: 0.4, y: 0.3 }, 0.01)).toBe(true);
    expect(hitsItem(shape(kind), { x: 0.4, y: 0.2 }, 0.01)).toBe(false);
  });

  it("hits a rectangle or ellipse on its outline, not inside it", () => {
    expect(hitsItem(shape("rectangle"), { x: 0.4, y: 0.2 }, 0.01)).toBe(true);
    expect(hitsItem(shape("rectangle"), { x: 0.4, y: 0.3 }, 0.01)).toBe(false);
    expect(hitsItem(shape("ellipse"), { x: 0.6, y: 0.3 }, 0.01)).toBe(true);
    expect(hitsItem(shape("ellipse"), { x: 0.6, y: 0.4 }, 0.01)).toBe(false);
    expect(hitsItem(shape("ellipse"), { x: 0.4, y: 0.3 }, 0.01)).toBe(false);
  });

  it("hits text anywhere in its box", () => {
    const text = {
      id: "t",
      type: "text" as const,
      color: "#000000",
      size: 0.04,
      at: { x: 0.1, y: 0.1 },
      lines: ["one", "two"],
      width: 0.2,
    };
    expect(hitsItem(text, { x: 0.2, y: 0.18 }, 0.01)).toBe(true);
    expect(hitsItem(text, { x: 0.4, y: 0.18 }, 0.01)).toBe(false);
  });
});

describe("wrapText", () => {
  const measure = (text: string) => text.length;

  it("breaks at spaces and keeps typed line breaks", () => {
    expect(wrapText("one two three\n\nfour", 7, measure)).toEqual(["one two", "three", "", "four"]);
  });

  it("splits a word that is too long for a line", () => {
    expect(wrapText("a abcdefgh", 3, measure)).toEqual(["a", "abc", "def", "gh"]);
  });
});
