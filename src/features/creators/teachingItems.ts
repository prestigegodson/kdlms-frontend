import type { CatalogStatus } from "@/api/teaching";

/** A subject or exam being edited; `id` is null for a suggestion that isn't saved yet. */
export interface ItemDraft {
  id: string | null;
  name: string;
  status: CatalogStatus;
}

export function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function sameItem(a: ItemDraft, b: ItemDraft): boolean {
  return a.id !== null && b.id !== null ? a.id === b.id : sameName(a.name, b.name);
}
