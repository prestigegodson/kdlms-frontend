import { apiFetch } from "@/api/client";
import type { Page } from "@/api/types";

/** Mirrors backend newsletter.domain.NewsletterStatus. */
export type NewsletterStatus = "DRAFT" | "SCHEDULED" | "SENDING" | "SENT" | "CANCELLED";

/** Mirrors backend shared.domain.TenantStatus, minus UNKNOWN (not a filter value). */
export type SchoolStatusFilter = "ACTIVE" | "SUSPENDED" | "ARCHIVED";

/**
 * Whose newsletters a call works on: the platform's (SYSTEM_ADMIN) or the caller's own school's
 * (SCHOOL_ADMIN). It only picks the endpoint - the server takes the school from the token.
 */
export type NewsletterScope = "platform" | "school";

/** Mirrors backend shared.domain.SchoolRecipientGroup. */
export type SchoolRecipientGroup = "GUARDIANS" | "TEACHERS" | "ADMINS" | "NON_TEACHING_STAFF";

/** Mirrors backend newsletter.domain.NewsletterBodyFormat. */
export type NewsletterBodyFormat = "HTML" | "RICH_TEXT";

/**
 * Who a newsletter goes to. Mirrors backend ManageNewslettersUseCase.AudienceView /
 * AdminNewslettersController.AudienceRequest. A school's newsletter uses `schoolGroups` alone, the
 * platform's everything else. An empty filter list means "no narrowing" on that
 * dimension; filters combine with AND, and only apply to the school-admin segment.
 */
export interface NewsletterAudience {
  schoolAdmins: boolean;
  schoolStatuses: SchoolStatusFilter[];
  packageIds: string[];
  schoolIds: string[];
  creators: boolean;
  customEmails: string[];
  schoolGroups: SchoolRecipientGroup[];
}

/** Mirrors backend ManageNewslettersUseCase.NewsletterView. */
export interface NewsletterView {
  id: string;
  subject: string;
  preheader: string | null;
  htmlBody: string;
  bodyFormat: NewsletterBodyFormat;
  audience: NewsletterAudience;
  status: NewsletterStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  suppressedCount: number;
  createdAt: string;
  updatedAt: string;
}

/** The list row - everything but the HTML body. */
export type NewsletterSummaryView = Omit<NewsletterView, "htmlBody" | "preheader">;

export interface SaveNewsletterRequest {
  subject: string;
  preheader: string;
  htmlBody: string;
  bodyFormat: NewsletterBodyFormat;
  audience: NewsletterAudience;
}

export interface SampleRecipient {
  email: string;
  name: string | null;
  schoolName: string | null;
}

/** Per-segment counts before de-duplication; `total` is who would actually be emailed. */
export interface AudiencePreview {
  schoolAdmins: number;
  creators: number;
  customEmails: number;
  duplicates: number;
  suppressed: number;
  total: number;
  sample: SampleRecipient[];
  /** People in each chosen group, and how many have no email on record - a school's newsletter only. */
  schoolGroups: Partial<Record<SchoolRecipientGroup, number>>;
  withoutEmail: number;
}

export type SuppressionReason = "UNSUBSCRIBED" | "MANUAL";

export interface SuppressionView {
  email: string;
  reason: SuppressionReason;
  sourceNewsletterId: string | null;
  createdAt: string;
}

export interface UnsubscribeStatus {
  maskedEmail: string;
  unsubscribed: boolean;
  /** Whose newsletters these are; null for the platform's. */
  schoolName: string | null;
}

/** Mirrors backend ManageNewslettersUseCase.MAX_TEST_RECIPIENTS. */
export const MAX_TEST_RECIPIENTS = 5;
/** Mirrors backend NewsletterHtml.MAX_LENGTH. */
export const MAX_HTML_LENGTH = 500_000;
/** Mirrors backend NewsletterAudience.MAX_CUSTOM_EMAILS. */
export const MAX_CUSTOM_EMAILS = 5_000;

const BASE: Record<NewsletterScope, string> = {
  platform: "/api/v1/admin/newsletters",
  school: "/api/v1/newsletters",
};
const SUPPRESSIONS: Record<NewsletterScope, string> = {
  platform: "/api/v1/admin/newsletter-suppressions",
  school: "/api/v1/newsletter-suppressions",
};

export function listNewsletters(
  scope: NewsletterScope,
  status: NewsletterStatus | "",
  page = 0,
  size = 20,
): Promise<Page<NewsletterSummaryView>> {
  const statusParam = status ? `&status=${status}` : "";
  return apiFetch<Page<NewsletterSummaryView>>(
    `${BASE[scope]}?page=${page}&size=${size}${statusParam}`,
  );
}

export function getNewsletter(scope: NewsletterScope, id: string): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(`${BASE[scope]}/${id}`);
}

export function createNewsletter(
  scope: NewsletterScope,
  request: SaveNewsletterRequest,
): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(BASE[scope], { method: "POST", body: JSON.stringify(request) });
}

export function updateNewsletter(
  scope: NewsletterScope,
  id: string,
  request: SaveNewsletterRequest,
): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(`${BASE[scope]}/${id}`, {
    method: "PUT",
    body: JSON.stringify(request),
  });
}

export function deleteNewsletter(scope: NewsletterScope, id: string): Promise<void> {
  return apiFetch<void>(`${BASE[scope]}/${id}`, { method: "DELETE" });
}

export function duplicateNewsletter(scope: NewsletterScope, id: string): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(`${BASE[scope]}/${id}/duplicate`, { method: "POST" });
}

export function previewAudience(
  scope: NewsletterScope,
  audience: NewsletterAudience,
): Promise<AudiencePreview> {
  return apiFetch<AudiencePreview>(`${BASE[scope]}/audience-preview`, {
    method: "POST",
    body: JSON.stringify(audience),
  });
}

/** An empty `emails` list sends the test to the caller's own address. */
export function sendTestNewsletter(
  scope: NewsletterScope,
  id: string,
  emails: string[],
): Promise<void> {
  return apiFetch<void>(`${BASE[scope]}/${id}/test`, {
    method: "POST",
    body: JSON.stringify({ emails }),
  });
}

export function sendNewsletterNow(scope: NewsletterScope, id: string): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(`${BASE[scope]}/${id}/send`, { method: "POST" });
}

/** `scheduledAt` is an ISO instant. */
export function scheduleNewsletter(
  scope: NewsletterScope,
  id: string,
  scheduledAt: string,
): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(`${BASE[scope]}/${id}/schedule`, {
    method: "POST",
    body: JSON.stringify({ scheduledAt }),
  });
}

export function unscheduleNewsletter(scope: NewsletterScope, id: string): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(`${BASE[scope]}/${id}/unschedule`, { method: "POST" });
}

export function cancelNewsletter(scope: NewsletterScope, id: string): Promise<NewsletterView> {
  return apiFetch<NewsletterView>(`${BASE[scope]}/${id}/cancel`, { method: "POST" });
}

export function listSuppressions(
  scope: NewsletterScope,
  query: string,
  page = 0,
  size = 20,
): Promise<Page<SuppressionView>> {
  return apiFetch<Page<SuppressionView>>(
    `${SUPPRESSIONS[scope]}?page=${page}&size=${size}&q=${encodeURIComponent(query)}`,
  );
}

export function addSuppression(scope: NewsletterScope, email: string): Promise<SuppressionView> {
  return apiFetch<SuppressionView>(SUPPRESSIONS[scope], {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function removeSuppression(scope: NewsletterScope, email: string): Promise<void> {
  return apiFetch<void>(`${SUPPRESSIONS[scope]}?email=${encodeURIComponent(email)}`, {
    method: "DELETE",
  });
}

/** Public - the landing page behind every newsletter's unsubscribe link. */
export function getUnsubscribeStatus(token: string): Promise<UnsubscribeStatus> {
  return apiFetch<UnsubscribeStatus>(
    `/api/v1/public/newsletter/unsubscribe?token=${encodeURIComponent(token)}`,
    { authenticated: false },
  );
}

export function confirmUnsubscribe(token: string): Promise<UnsubscribeStatus> {
  return apiFetch<UnsubscribeStatus>("/api/v1/public/newsletter/unsubscribe", {
    method: "POST",
    authenticated: false,
    body: JSON.stringify({ token }),
  });
}
