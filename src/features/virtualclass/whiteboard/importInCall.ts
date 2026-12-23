/**
 * Runs an `import()` whose failure mustn't touch the page. `main.tsx` reloads the page when a
 * script fails to load. That would end the call and lose the board, so keep the event from it.
 */
export async function importInCall<T>(load: () => Promise<T>): Promise<T> {
  const keepPage = (event: Event) => event.stopImmediatePropagation();
  window.addEventListener("vite:preloadError", keepPage, { capture: true });
  try {
    return await load();
  } finally {
    window.removeEventListener("vite:preloadError", keepPage, { capture: true });
  }
}
