import type { BoardPage } from "./boardModel";
import { readBytes } from "./readBytes";

/**
 * Unsaved boards, kept in this browser so that a refresh or a crash doesn't lose them. Page images
 * are stored apart from the drawing and once each, so saving a draft stays quick. `authStore.ts`
 * loads this file on every page: keep it small.
 */

const DATABASE = "kdlms-whiteboard-drafts";
const DRAFTS = "drafts";
const IMAGES = "images";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface BoardDraft {
  pages: BoardPage[];
  currentPageId: string;
  title: string;
  /** The saved board this has unsaved changes to. */
  whiteboardId: string | null;
  savedAt: number;
}

/** Goes up when the drafts are cleared, so a save that was under way doesn't bring one back. */
let clearings = 0;

export const draftKey = (userId: string, occurrenceId: string) => `${userId}/${occurrenceId}`;
const imageKey = (key: string, pageId: string) => `${key}/${pageId}`;
const imagesOf = (key: string) => IDBKeyRange.bound(`${key}/`, `${key}/\uffff`);

/** `stored` holds the pages whose image is already there, and is added to. */
export async function saveDraft(
  key: string,
  draft: BoardDraft,
  images: ReadonlyMap<string, Blob>,
  stored: Set<string>,
): Promise<void> {
  const clearing = clearings;
  const added: [string, Uint8Array][] = [];
  for (const [pageId, image] of Array.from(images)) {
    // As bytes: Safari has lost Blobs kept in IndexedDB.
    if (!stored.has(pageId)) added.push([pageId, await readBytes(image)]);
  }
  if (clearing !== clearings) return;
  const removed = Array.from(stored).filter((pageId) => !images.has(pageId));
  await inTransaction((drafts, imageStore) => {
    drafts.put(draft, key);
    added.forEach(([pageId, bytes]) => imageStore.put(bytes, imageKey(key, pageId)));
    removed.forEach((pageId) => imageStore.delete(imageKey(key, pageId)));
  });
  added.forEach(([pageId]) => stored.add(pageId));
  removed.forEach((pageId) => stored.delete(pageId));
}

/** Also deletes every draft that has grown too old. */
export async function loadDraft(
  key: string,
): Promise<{ draft: BoardDraft; images: Map<string, Blob> } | null> {
  const oldest = Date.now() - MAX_AGE_MS;
  const found = await inTransaction((drafts, imageStore) => {
    const all = drafts.openCursor();
    all.onsuccess = () => {
      const cursor = all.result;
      if (!cursor) return;
      if ((cursor.value as BoardDraft).savedAt < oldest) {
        cursor.delete();
        imageStore.delete(imagesOf(String(cursor.key)));
      }
      cursor.continue();
    };
    return {
      draft: drafts.get(key),
      names: imageStore.getAllKeys(imagesOf(key)),
      jpegs: imageStore.getAll(imagesOf(key)),
    };
  });
  const draft = found.draft.result as BoardDraft | undefined;
  if (!draft || draft.savedAt < oldest) return null;
  const jpegs = found.jpegs.result as Uint8Array<ArrayBuffer>[];
  const images = new Map(
    found.names.result.map((name, index): [string, Blob] => [
      String(name).slice(key.length + 1),
      new Blob([jpegs[index]], { type: "image/jpeg" }),
    ]),
  );
  return { draft, images };
}

export async function deleteDraft(key: string): Promise<void> {
  await inTransaction((drafts, imageStore) => {
    drafts.delete(key);
    imageStore.delete(imagesOf(key));
  });
}

/** Everyone's: the next person to sign in here may be someone else. */
export function clearDrafts(): void {
  clearings++;
  try {
    indexedDB.deleteDatabase(DATABASE);
  } catch {
    // No IndexedDB, so no drafts.
  }
}

async function inTransaction<T>(
  work: (drafts: IDBObjectStore, images: IDBObjectStore) => T,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction([DRAFTS, IMAGES], "readwrite");
      const result = work(transaction.objectStore(DRAFTS), transaction.objectStore(IMAGES));
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error ?? new Error("Draft not stored"));
    });
  } finally {
    // An open connection would hold up `clearDrafts`.
    database.close();
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(DRAFTS);
      request.result.createObjectStore(IMAGES);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("No draft storage"));
  });
}
