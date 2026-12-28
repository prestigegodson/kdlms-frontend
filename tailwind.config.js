import defaultTheme from "tailwindcss/defaultTheme";
import plugin from "tailwindcss/plugin";
import { dark, light } from "./tailwind.palette.js";

/*
 * Pinned to Tailwind 3.4: v4's output (oklch palette, color-mix() opacity,
 * @layer/@property) doesn't parse on the older kids' tablets schools use, so
 * the app showed index.html's "Please update your browser" gate. Don't upgrade
 * to v4 without re-checking package.json's "browserslist" floor.
 *
 * Design tokens: neutrals are Tailwind's slate and semantic colors are its green/amber/red/blue; only
 * brand (indigo) and accent (amber CTA) are custom. All values, light and dark, are in
 * tailwind.palette.js. Hover states use brand 600, text-on-tint uses 800.
 */

/**
 * Tailwind colours that read the palette's variables, e.g. `rgba(var(--bg-slate-50), <alpha-value>)`.
 * Keep the comma form: the build can't lower `rgb(var(--x) / a)`, so Chrome 64 would drop the colour.
 */
function themed(role) {
  const color = (name) => `rgba(var(--${role}-${name}), <alpha-value>)`;
  return Object.fromEntries(
    Object.entries(light[role]).map(([name, scale]) => [
      name,
      typeof scale === "string"
        ? color(name)
        : Object.fromEntries(Object.keys(scale).map((shade) => [shade, color(`${name}-${shade}`)])),
    ]),
  );
}

/** One theme's variables: `--bg-slate-50: 248, 250, 252` and so on. */
function themeVars(theme) {
  const vars = {};
  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
  for (const [role, palette] of Object.entries(theme)) {
    for (const [name, scale] of Object.entries(palette)) {
      if (typeof scale === "string") vars[`--${role}-${name}`] = channels(scale);
      else
        for (const [shade, hex] of Object.entries(scale))
          vars[`--${role}-${name}-${shade}`] = channels(hex);
    }
  }
  // Ready-made colours for index.css and inline styles, mostly outlines and lines.
  for (const name of ["brand", "accent"]) {
    for (const [shade, hex] of Object.entries(theme.border[name]))
      vars[`--color-${name}-${shade}`] = hex;
  }
  return vars;
}

const bg = themed("bg");
const text = themed("text");
const border = themed("border");

/*
 * The AI Agent panel's dark theme, the only dark surface in the app. `raised` is what sits on the
 * panel (message box, bubbles), `track`/`selected` are the Guide/Do switch.
 */
const agent = {
  panel: "#212121",
  raised: "#303030",
  track: "#1b1b1b",
  selected: "#4a4a4a",
  border: "#454545",
};

/* controls (inputs/buttons) 6px, panels (alerts/menus) 8px, cards/modals 12px */
const radius = { control: "6px", panel: "8px", card: "12px" };

/*
 * MobileTabBar's touch-row height, below `lg` only. Registered as spacing so
 * `h-tabbar`/`bottom-tabbar`/`pb-tabbar-safe` generate as first-class
 * utilities rather than fragile arbitrary values. `-safe` bakes in the bottom
 * safe-area inset for consumers that sit above the bar itself (PortalShell's
 * <main>); the bar's own padding uses the inset directly.
 */
const spacing = {
  tabbar: "3.5rem",
  "tabbar-safe": "calc(3.5rem + env(safe-area-inset-bottom))",
  // The Agent panel's width beside the page, and the room PortalShell makes for it.
  agent: "26.25rem",
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  // `dark:` works inside an element with the `dark` class - only the Agent panel. Not "class" or
  // "selector": those emit :is()/:where(), which old tablets lack.
  darkMode: ["variant", [".dark &", "&.dark"]],
  future: {
    // v4 behaviour: `hover:` only applies on devices that can hover, so a tap
    // on a tablet doesn't leave hover styles stuck on.
    hoverOnlyWhenSupported: true,
  },
  theme: {
    screens: {
      ...defaultTheme.screens,
      /*
       * Mobile chrome boundary (mobile-plan.md "Two boundaries"): below `lg`
       * (1024px) the sidebar becomes a bottom tab bar + app bar. The density
       * boundary is `md` (767.98px, just below Tailwind's `md`), named here so
       * feature code never repeats the literal - matches index.css's
       * `.responsive-table` query. A screen (listed last) rather than a plain
       * variant so its rules are emitted after `sm:`/`md:` and win the
       * 640-767px overlap, as v4's @custom-variant did.
       */
      mobile: { raw: "(max-width: 767.98px)" },
    },
    extend: {
      // The default for ring, stroke, outline and divide. `ring-white` is a cut-out against the card.
      colors: { ...border, white: bg.white, agent },
      backgroundColor: bg,
      gradientColorStops: bg,
      boxShadowColor: bg,
      accentColor: bg,
      textColor: { ...text, white: "#ffffff" },
      fill: text,
      placeholderColor: text,
      fontFamily: {
        sans: ['"Inter Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        display: ['"Lexend Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: radius,
      spacing,
      // The code was written against v4's defaults, which differ from v3's -
      // these keep the rendered result identical.
      borderColor: { ...border, white: "#ffffff", DEFAULT: "currentColor" },
      ringWidth: { DEFAULT: "1px" },
      ringColor: { DEFAULT: "currentColor" },
      boxShadow: {
        "2xs": "0 1px rgb(0 0 0 / 0.05)",
        xs: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
        sm: "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)",
      },
    },
  },
  plugins: [
    plugin(({ addVariant, addBase }) => {
      /*
       * A non-min-width screen (`mobile` above) switches off v3's built-in
       * `max-*` variants, so the ones in use are re-added with v3's own
       * definitions. Plugin variants sort before the screens, as `max-*` did.
       */
      addVariant("max-sm", `@media not all and (min-width: ${defaultTheme.screens.sm})`);
      addVariant("max-lg", `@media not all and (min-width: ${defaultTheme.screens.lg})`);

      // v3 doesn't expose theme values as CSS variables the way v4's @theme
      // did, but index.css and a few inline styles read them via var().
      const vars = {};
      for (const [k, v] of Object.entries(radius)) vars[`--radius-${k}`] = v;
      for (const [k, v] of Object.entries(spacing)) vars[`--spacing-${k}`] = v;
      addBase({
        ":root": vars,
        // `theme-light` keeps one area light inside a dark page.
        ":root, .theme-light": themeVars(light),
        // Screen only, so printing is always light. `:root`, not any `.dark`: the Agent panel puts
        // `dark` on itself and still has its own dark colours. Written as an attribute because
        // Tailwind emits a second, `!important` copy for a `.dark` class (it reads `!dark` in code).
        "@media screen": { ':root[class~="dark"]': { ...themeVars(dark), "color-scheme": "dark" } },
      });
    }),
  ],
};
