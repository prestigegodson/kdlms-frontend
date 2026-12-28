import colors from "tailwindcss/colors.js";

/*
 * Every themed colour, in both themes. tailwind.config.js turns these into CSS variables.
 *
 * Backgrounds, text and borders have separate values because dark mode treats them differently:
 * `bg-white` becomes a dark card while `text-white` stays white, and `bg-brand-500` stays solid while
 * `text-brand-500` gets lighter. In the light theme all three are the same.
 */

const brand = {
  50: "#eef1fc",
  100: "#d6ddf8",
  200: "#aebaf1",
  300: "#8698ea",
  400: "#5d75e3",
  500: "#3b4fd9",
  600: "#2f3fae",
  700: "#243083",
  800: "#182057",
};

/*
 * Accent amber is reserved for the one key CTA per view - never for status/warning, which stays on
 * the semantic `amber` scale as a tint, not a fill.
 */
const accent = {
  50: "#fff7e6",
  100: "#fdecc4",
  200: "#fbd888",
  300: "#f9c44d",
  500: "#f59e0b",
  600: "#c47d08",
  800: "#623e04",
};

const { slate, red, green, amber, blue, emerald, indigo } = colors;
const status = { red, green, amber, blue, emerald, indigo };
const base = { white: "#ffffff", slate, brand, accent, ...status };

export const light = { bg: base, text: base, border: base };

/** The status colours with some shades swapped for others of the same colour, e.g. `{ 50: 950 }`. */
function remapStatus(shades) {
  return Object.fromEntries(
    Object.entries(status).map(([name, scale]) => [
      name,
      {
        ...scale,
        ...Object.fromEntries(Object.entries(shades).map(([to, from]) => [to, scale[from]])),
      },
    ]),
  );
}

export const dark = {
  // Tints go dark; solid fills stay as they are so white text on them stays readable.
  bg: {
    white: "#1a2438",
    slate: {
      ...slate,
      50: "#0f172a",
      100: "#26324a",
      200: "#334155",
      300: "#475569",
      400: "#64748b",
    },
    brand: { ...brand, 50: "#1c2750", 100: "#26336b", 200: "#34458f", 300: "#4458b3" },
    accent: { ...accent, 50: "#33260f", 100: "#453312", 200: "#5f4715", 300: "#8a6414" },
    ...remapStatus({ 50: 950, 100: 900, 200: 800 }),
  },
  // Light shades (`text-brand-100`, `text-amber-950`) are used on solid fills, so they don't change.
  text: {
    white: "#ffffff",
    slate: {
      ...slate,
      300: "#55647b",
      400: "#8291a8",
      500: "#a3b0c3",
      600: "#b4c0d0",
      700: "#cbd5e1",
      800: "#e2e8f0",
      900: "#f1f5f9",
    },
    brand: {
      ...brand,
      400: "#8093ee",
      500: "#93a5f3",
      600: "#a9b8f6",
      700: "#b9c5f8",
      800: "#cfd8fb",
    },
    accent: { ...accent, 500: "#f9b233", 600: "#f9c44d", 800: "#fbd888" },
    ...remapStatus({ 500: 400, 600: 400, 700: 300, 800: 200, 900: 100 }),
  },
  border: {
    white: "#ffffff",
    slate: {
      ...slate,
      50: "#1f2a3f",
      100: "#243044",
      200: "#2e3b52",
      300: "#475569",
      400: "#64748b",
      500: "#8291a8",
      600: "#a3b0c3",
      700: "#cbd5e1",
      800: "#e2e8f0",
      900: "#f1f5f9",
    },
    brand: {
      50: "#222e5c",
      100: "#2b3768",
      200: "#3a4a8c",
      300: "#4c5fb5",
      400: "#5d75e3",
      500: "#7c90ee",
      600: "#8fa1f0",
      700: "#a9b8f6",
      800: "#cfd8fb",
    },
    accent: { ...accent, 50: "#453312", 100: "#5f4715", 200: "#7a5a18", 300: "#a87a16" },
    ...remapStatus({ 50: 950, 100: 900, 200: 800, 300: 700, 400: 600 }),
  },
};
