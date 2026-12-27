const WAIT_MS = 5_000;
const POLL_MS = 100;
const SHOWN_MS = 5_000;

/** Scrolls to and outlines a `data-tour` element, waiting for a page that's still loading. False if it never shows. */
export async function highlightTarget(target: string, waitMs = WAIT_MS): Promise<boolean> {
  const giveUpAt = Date.now() + waitMs;
  let element = findVisible(target);
  while (!element && Date.now() < giveUpAt) {
    await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
    element = findVisible(target);
  }
  if (!element) {
    return false;
  }
  const found = element;
  found.scrollIntoView({ block: "center", behavior: "smooth" });
  found.classList.add("agent-highlight");
  window.setTimeout(() => found.classList.remove("agent-highlight"), SHOWN_MS);
  return true;
}

/** The first match on screen - a filter row or sidebar can be in the page but hidden on a phone. */
function findVisible(target: string): Element | undefined {
  return Array.from(document.querySelectorAll(`[data-tour="${target}"]`)).find(
    (element) => element.getClientRects().length > 0,
  );
}
