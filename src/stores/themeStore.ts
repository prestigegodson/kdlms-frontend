import { create } from "zustand";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

/*
 * index.html's head script repeats the key, the colours and the rules below, so the theme is right
 * before first paint. Change both together; themeStore.test.ts checks that they agree.
 */
const STORAGE_KEY = "kdlms.theme";
/** The phone's browser bar: brand in light, the header's colour in dark. */
const BAR_COLOR: Record<ResolvedTheme, string> = { light: "#3B4FD9", dark: "#1a2438" };

interface ThemeState {
  /** What the user chose. */
  mode: ThemeMode;
  /** What is showing: `mode`, with "system" worked out. */
  resolved: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
}

/** Kept here because old Safari can drop the listeners of a list nothing refers to. */
let systemDark: MediaQueryList | null = null;

function savedMode(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

function apply(mode: ThemeMode): void {
  const resolved = mode === "system" ? (systemDark?.matches ? "dark" : "light") : mode;
  document.documentElement.classList.toggle("dark", resolved === "dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR[resolved]);
  useThemeStore.setState({ mode, resolved });
}

/**
 * Light, dark or the device's own setting. It belongs to the device rather than the user, so
 * `authStore.logout()` does not reset it (like `installPromptStore`).
 */
export const useThemeStore = create<ThemeState>()(() => ({
  mode: "system",
  resolved: "light",
  setMode: (mode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Storage is blocked: the choice lasts until the page reloads.
    }
    apply(mode);
  },
}));

/** Applies the saved choice, then follows the system setting and other tabs. Called once, from main.tsx. */
export function initTheme(): void {
  systemDark = window.matchMedia?.("(prefers-color-scheme: dark)") ?? null;
  apply(savedMode());
  systemDark?.addEventListener("change", () => apply(useThemeStore.getState().mode));
  window.addEventListener("storage", (event) => {
    // A null key means the other tab cleared everything.
    if (event.key === STORAGE_KEY || event.key === null) {
      apply(savedMode());
    }
  });
}
