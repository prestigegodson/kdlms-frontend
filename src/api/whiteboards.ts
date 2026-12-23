import { apiFetch } from "@/api/client";
import type { Page } from "@/api/types";

/**
 * Whiteboards a tutor saved from a class's live sessions - mirrors backend
 * virtualclass.application.port.in.ManageWhiteboardsUseCase / MyWhiteboardsUseCase. Learners and
 * guardians see a board only while it is shared, and only its PDF.
 */

export const WHITEBOARD_TITLE_MAX = 200;

export interface Whiteboard {
  id: string;
  classId: string;
  /** Absent once the session itself is gone. */
  occurrenceId?: string | null;
  title: string;
  pageCount: number;
  /** Absent (the API omits nulls) or null while the board is tutor-only. */
  sharedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MyWhiteboard {
  id: string;
  title: string;
  pageCount: number;
  createdAt: string;
}

/** Both uploaded with `uploadMediaFile`, for the purpose "WHITEBOARD". */
export interface WhiteboardFiles {
  pageCount: number;
  pdfFileId: string;
  boardFileId: string;
}

/** A short-lived link to the bucket. */
export interface FileUrl {
  url: string;
  expiresAt: string;
}

const base = (classId: string) => `/api/v1/virtual-classes/${classId}/whiteboards`;
const mine = (classId: string) => `/api/v1/learner/classes/${classId}/whiteboards`;
const wards = (learnerId: string, classId: string) =>
  `/api/v1/me/online-classes/${learnerId}/classes/${classId}/whiteboards`;

export function listWhiteboards(classId: string, page: number): Promise<Page<Whiteboard>> {
  return apiFetch<Page<Whiteboard>>(`${base(classId)}?page=${page}`);
}

export function createWhiteboard(
  classId: string,
  input: { occurrenceId: string; title: string; files: WhiteboardFiles },
): Promise<Whiteboard> {
  return apiFetch<Whiteboard>(base(classId), { method: "POST", body: JSON.stringify(input) });
}

/** Without `files` it is only renamed. */
export function updateWhiteboard(
  classId: string,
  whiteboardId: string,
  input: { title: string; files?: WhiteboardFiles },
): Promise<Whiteboard> {
  return apiFetch<Whiteboard>(`${base(classId)}/${whiteboardId}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function shareWhiteboard(classId: string, whiteboardId: string): Promise<Whiteboard> {
  return apiFetch<Whiteboard>(`${base(classId)}/${whiteboardId}/share`, { method: "POST" });
}

export function unshareWhiteboard(classId: string, whiteboardId: string): Promise<Whiteboard> {
  return apiFetch<Whiteboard>(`${base(classId)}/${whiteboardId}/unshare`, { method: "POST" });
}

export function deleteWhiteboard(classId: string, whiteboardId: string): Promise<void> {
  return apiFetch<void>(`${base(classId)}/${whiteboardId}`, { method: "DELETE" });
}

export function getWhiteboardPdfUrl(classId: string, whiteboardId: string): Promise<FileUrl> {
  return apiFetch<FileUrl>(`${base(classId)}/${whiteboardId}/pdf-url`);
}

/** The editable board file, straight from the bucket: without our token, which isn't its business. */
export async function downloadBoardFile(classId: string, whiteboardId: string): Promise<Blob> {
  const { url } = await apiFetch<FileUrl>(`${base(classId)}/${whiteboardId}/board-url`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Board download failed (${response.status})`);
  return response.blob();
}

export function listMyWhiteboards(classId: string, page: number): Promise<Page<MyWhiteboard>> {
  return apiFetch<Page<MyWhiteboard>>(`${mine(classId)}?page=${page}`);
}

export function getMyWhiteboardPdfUrl(classId: string, whiteboardId: string): Promise<FileUrl> {
  return apiFetch<FileUrl>(`${mine(classId)}/${whiteboardId}/pdf-url`);
}

export function listWardWhiteboards(
  learnerId: string,
  classId: string,
  page: number,
): Promise<Page<MyWhiteboard>> {
  return apiFetch<Page<MyWhiteboard>>(`${wards(learnerId, classId)}?page=${page}`);
}

export function getWardWhiteboardPdfUrl(
  learnerId: string,
  classId: string,
  whiteboardId: string,
): Promise<FileUrl> {
  return apiFetch<FileUrl>(`${wards(learnerId, classId)}/${whiteboardId}/pdf-url`);
}
