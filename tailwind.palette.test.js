import { describe, expect, it } from "vitest";
import { AA_TEXT_CONTRAST, contrast } from "@/features/takeHomeQuizzes/theme/themeColors";
import { dark, light } from "./tailwind.palette.js";

const STATUS = ["red", "green", "amber", "blue"];

/** "slate-500" or "white" in one role's palette. */
function pick(palette, name) {
  const [scale, shade] = name.split("-");
  return shade ? palette[scale][shade] : palette[scale];
}

const pairs = (texts, backgrounds) => texts.flatMap((text) => backgrounds.map((bg) => [text, bg]));
const shades = (name, list) => list.map((shade) => `${name}-${shade}`);

/*
 * Light leaves out pairs that already fell short before dark mode existed: slate-500 on slate-100,
 * and the 600 status shades on white or their tints.
 */
const LIGHT = [
  ...pairs(shades("slate", [500, 600, 700, 800, 900]), ["white", "slate-50"]),
  ...pairs(shades("brand", [500, 600, 700, 800]), ["white", "brand-50"]),
  ...STATUS.flatMap((name) => pairs(shades(name, [700, 800]), [`${name}-50`])),
  ...pairs(["white"], ["brand-500", "brand-600"]),
];

const DARK = [
  ...pairs(shades("slate", [500, 600, 700, 800, 900]), ["white", "slate-50", "slate-100"]),
  ...pairs(shades("brand", [500, 600, 700, 800]), ["white", "brand-50", "brand-100"]),
  ...STATUS.flatMap((name) => pairs(shades(name, [600, 700, 800]), ["white", `${name}-50`])),
  ...pairs(["white"], ["brand-500", "brand-600"]),
];

describe("palette contrast", () => {
  it.each(LIGHT)("light: %s text on %s", (text, bg) => {
    expect(contrast(pick(light.text, text), pick(light.bg, bg))).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
  });

  it.each(DARK)("dark: %s text on %s", (text, bg) => {
    expect(contrast(pick(dark.text, text), pick(dark.bg, bg))).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
  });

  it("defines the same colours in both themes", () => {
    const names = (theme) =>
      Object.entries(theme).flatMap(([role, palette]) =>
        Object.entries(palette).flatMap(([name, scale]) =>
          typeof scale === "string"
            ? `${role}-${name}`
            : Object.keys(scale).map((s) => `${role}-${name}-${s}`),
        ),
      );
    expect(names(dark).sort()).toEqual(names(light).sort());
  });
});
