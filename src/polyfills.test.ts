import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("gives old iOS media query lists addEventListener and removeEventListener", async () => {
  const listeners = new Set<unknown>();
  class OldList {
    addListener(listener: unknown) {
      listeners.add(listener);
    }
    removeListener(listener: unknown) {
      listeners.delete(listener);
    }
  }
  vi.stubGlobal("matchMedia", () => new OldList());
  await import("@/polyfills");

  const list = window.matchMedia("(min-width: 1px)");
  const listener = () => undefined;
  list.addEventListener("change", listener);
  expect(listeners.has(listener)).toBe(true);
  list.removeEventListener("change", listener);
  expect(listeners.size).toBe(0);
});
