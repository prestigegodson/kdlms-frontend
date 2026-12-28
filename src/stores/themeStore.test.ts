import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import indexHtml from "../../index.html?raw";
import * as authApi from "@/api/auth";
import { useAuthStore } from "@/stores/authStore";
import { initTheme, useThemeStore } from "@/stores/themeStore";

vi.mock("@/api/auth");

const KEY = "kdlms.theme";
const root = document.documentElement;
const isDark = () => root.classList.contains("dark");
const barColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute("content");

/** Stubs the device's theme and returns a function that changes it. */
function stubSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  const list = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
  };
  vi.stubGlobal("matchMedia", () => list);
  return (next: boolean) => {
    list.matches = next;
    listeners.forEach((listener) => listener());
  };
}

function resetPage() {
  root.className = "";
  document.head.innerHTML = '<meta name="theme-color" content="#3B4FD9" />';
}

describe("themeStore", () => {
  beforeEach(() => {
    localStorage.clear();
    resetPage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("follows the system by default, and live", () => {
    const setSystem = stubSystem(true);
    initTheme();
    expect(useThemeStore.getState()).toMatchObject({ theme: "dark" });
    expect(isDark()).toBe(true);
    expect(barColor()).toBe("#1a2438");

    setSystem(false);
    expect(useThemeStore.getState().theme).toBe("light");
    expect(isDark()).toBe(false);
    expect(barColor()).toBe("#3B4FD9");
  });

  it("is light when the browser can't report a system theme", () => {
    vi.stubGlobal("matchMedia", undefined);
    initTheme();
    expect(useThemeStore.getState()).toMatchObject({ theme: "light" });
  });

  it("saves the choice, restores it, and then ignores the system", () => {
    const setSystem = stubSystem(false);
    initTheme();
    useThemeStore.getState().setTheme("dark");
    expect(localStorage.getItem(KEY)).toBe("dark");

    resetPage();
    initTheme();
    expect(isDark()).toBe(true);
    setSystem(true);
    setSystem(false);
    expect(isDark()).toBe(true);
  });

  // "system" was an option once, so some devices still have it saved.
  it.each(["system", "purple"])("follows the system when %s is saved", (saved) => {
    localStorage.setItem(KEY, saved);
    stubSystem(true);
    initTheme();
    expect(useThemeStore.getState()).toMatchObject({ theme: "dark" });
  });

  it("still switches when storage is blocked", () => {
    const setSystem = stubSystem(false);
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    initTheme();
    useThemeStore.getState().setTheme("dark");
    expect(isDark()).toBe(true);
    setSystem(false);
    expect(isDark()).toBe(true);
  });

  it("follows a change made in another tab", () => {
    stubSystem(false);
    initTheme();
    localStorage.setItem(KEY, "dark");
    window.dispatchEvent(new StorageEvent("storage", { key: "something-else" }));
    expect(isDark()).toBe(false);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    expect(isDark()).toBe(true);
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(useThemeStore.getState().theme).toBe("light");
  });

  it("keeps the choice on logout", () => {
    vi.mocked(authApi.logout).mockResolvedValue(undefined);
    stubSystem(false);
    initTheme();
    useThemeStore.getState().setTheme("dark");
    useAuthStore.getState().logout();
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(localStorage.getItem(KEY)).toBe("dark");
    expect(isDark()).toBe(true);
  });

  describe("index.html's first-paint script agrees with the store", () => {
    const script = /<script id="theme-script">([\s\S]*?)<\/script>/.exec(indexHtml)![1];

    it.each(
      [null, "light", "dark", "system", "purple"].flatMap((saved) =>
        [true, false].map((system) => ({ saved, system })),
      ),
    )("saved $saved, system dark $system", ({ saved, system }) => {
      if (saved) localStorage.setItem(KEY, saved);
      stubSystem(system);

      new Function(script)();
      const painted = { dark: isDark(), bar: barColor() };

      resetPage();
      initTheme();
      expect(painted).toEqual({ dark: isDark(), bar: barColor() });
    });
  });
});
