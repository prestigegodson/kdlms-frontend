import { create } from "zustand";

export type Theme = "light" | "dark";

/*
 * index.html's head script repeats the key, the colours and the rules below, so the theme is right
 * before first paint. Change both together; themeStore.test.ts checks that they agree.
 */
const STORAGE_KEY = "kdlms.theme";
/** The phone's browser bar: brand in light, the header's colour in dark. */
const BAR_COLOR: Record<Theme, string> = { light: "#3B4FD9", dark: "#1a2438" };

interface ThemeState {
  /** What is showing. */
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

/** Kept here because old Safari can drop the listeners of a list nothing refers to. */
let systemDark: MediaQueryList | null = null;
/** What the user picked, or null to follow the device. */
let chosen: Theme | null = null;

function savedTheme(): Theme | null {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null;
  }
}

function apply(): void {
  const theme = chosen ?? (systemDark?.matches ? "dark" : "light");
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR[theme]);
  useThemeStore.setState({ theme });
}

/**
 * Light or dark: the device's own setting until the user picks one. The pick belongs to the device
 * rather than the user, so `authStore.logout()` does not reset it (like `installPromptStore`).
 */
export const useThemeStore = create<ThemeState>()(() => ({
  theme: "light",
  setTheme: (theme) => {
    chosen = theme;
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage is blocked: the choice lasts until the page reloads.
    }
    apply();
  },
}));

/** Applies the saved choice, then follows the system setting and other tabs. Called once, from main.tsx. */
export function initTheme(): void {
  systemDark = window.matchMedia?.("(prefers-color-scheme: dark)") ?? null;
  chosen = savedTheme();
  apply();
  systemDark?.addEventListener("change", apply);
  window.addEventListener("storage", (event) => {
    // A null key means the other tab cleared everything.
    if (event.key === STORAGE_KEY || event.key === null) {
      chosen = savedTheme();
      apply();
    }
  });
}
