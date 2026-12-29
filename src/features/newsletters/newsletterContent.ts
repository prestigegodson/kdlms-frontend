import type { ComponentProps } from "react";
import type {
  NewsletterAudience,
  NewsletterBodyFormat,
  NewsletterScope,
  NewsletterStatus,
  SchoolRecipientGroup,
} from "@/api/newsletters";
import type { Badge } from "@/components/ui/Badge";

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>["variant"]>;

export const NEWSLETTER_STATUS_LABEL: Record<NewsletterStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  SENDING: "Sending",
  SENT: "Sent",
  CANCELLED: "Cancelled",
};

/** Green/red only for real outcomes (style_guide.md) - a draft or a cancelled send is neutral. */
export const NEWSLETTER_STATUS_VARIANT: Record<NewsletterStatus, BadgeVariant> = {
  DRAFT: "neutral",
  SCHEDULED: "info",
  SENDING: "warning",
  SENT: "success",
  CANCELLED: "neutral",
};

/** The merge tags the backend fills per recipient - see backend newsletter.domain.MergeTags. */
export const MERGE_TAGS: Array<{ tag: string; label: string; sample: string }> = [
  { tag: "{{name}}", label: "Name", sample: "Ada Obi" },
  { tag: "{{school_name}}", label: "School name", sample: "Greenwood Academy" },
  { tag: "{{email}}", label: "Email", sample: "ada@example.com" },
  { tag: "{{unsubscribe_url}}", label: "Unsubscribe link", sample: "#unsubscribe" },
];

const UNSUBSCRIBE_TAG = "{{unsubscribe_url}}";

/** Where each sender's newsletter screens live. */
export const NEWSLETTERS_PATH: Record<NewsletterScope, string> = {
  platform: "/admin/newsletters",
  school: "/school/newsletters",
};

export const SCHOOL_GROUPS: Array<{ value: SchoolRecipientGroup; label: string; hint: string }> = [
  { value: "GUARDIANS", label: "Guardians", hint: "Guardians of current students." },
  { value: "TEACHERS", label: "Teachers", hint: "Every active teacher account." },
  { value: "ADMINS", label: "Admins", hint: "School and branch admins." },
  {
    value: "NON_TEACHING_STAFF",
    label: "Non-teaching staff",
    hint: "Inventory managers, and staff under Staff & clock-in who have an email.",
  },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Mirrors the backend's NewsletterHtml.wrapInLayout - keep the two alike. */
function wrapInLayout(html: string, senderName: string): string {
  return (
    '<html><body style="margin:0;padding:24px 12px;background-color:#f1f5f9">' +
    '<div style="margin:0 auto;max-width:600px;padding:32px 24px;background-color:#ffffff;' +
    "border-radius:8px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;" +
    'color:#1e293b"><div style="margin:0 0 24px;padding:0 0 16px;border-bottom:1px solid #e2e8f0;' +
    `font-size:18px;font-weight:bold">${escapeHtml(senderName)}</div>${html}</div></body></html>`
  );
}

interface PreviewOptions {
  bodyFormat?: NewsletterBodyFormat;
  /** The sending school; absent for a platform newsletter. */
  schoolName?: string;
}

/**
 * The HTML exactly as the preview pane shows it: merge tags filled with sample values, and - as
 * the backend's NewsletterHtml.forSending does - the compliance footer appended when the body has
 * no unsubscribe link of its own, so the admin sees what recipients will get. (The hidden
 * preheader is shown beside the subject in the preview's inbox line instead.)
 */
export function previewHtml(
  html: string,
  { bodyFormat = "HTML", schoolName }: PreviewOptions = {},
): string {
  let result = bodyFormat === "RICH_TEXT" ? wrapInLayout(html, schoolName ?? "KDLMS") : html;
  if (!html.includes(UNSUBSCRIBE_TAG)) {
    const footer =
      '<div style="margin:24px auto 0;max-width:600px;padding:16px;text-align:center;' +
      'font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#64748b">' +
      (schoolName
        ? `You're receiving this email because you're connected to ${escapeHtml(schoolName)}. `
        : "You're receiving this email because you use KDLMS. ") +
      `<a href="${UNSUBSCRIBE_TAG}" style="color:#64748b;text-decoration:underline">Unsubscribe</a></div>`;
    result = /<\/body>/i.test(result)
      ? result.replace(/<\/body>/i, () => `${footer}</body>`)
      : result + footer;
  }
  for (const { tag, sample } of MERGE_TAGS) {
    const value = tag === "{{school_name}}" && schoolName ? escapeHtml(schoolName) : sample;
    result = result.split(tag).join(value);
  }
  return result;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMBEDDED_EMAIL = /[^\s,;"'<>()[\]]+@[^\s,;"'<>()[\]]+\.[^\s,;"'<>()[\]]+/g;

/** Splits pasted text (commas, semicolons, spaces or new lines) into lower-cased, de-duplicated addresses. */
export function parseEmailList(text: string): { valid: string[]; invalid: string[] } {
  const valid = new Set<string>();
  const invalid = new Set<string>();
  for (const raw of text.split(/[\s,;]+/)) {
    const email = raw.trim().toLowerCase();
    if (!email) continue;
    if (EMAIL_PATTERN.test(email)) valid.add(email);
    else invalid.add(raw.trim());
  }
  return { valid: [...valid], invalid: [...invalid] };
}

/** Every address-shaped token in an uploaded CSV/text file, whatever its column layout. */
export function extractEmails(text: string): string[] {
  return [...new Set((text.match(EMBEDDED_EMAIL) ?? []).map((email) => email.toLowerCase()))];
}

/** One line describing an audience, for the list page. */
export function describeAudience(audience: NewsletterAudience): string {
  const parts: string[] = [];
  if (audience.schoolAdmins) {
    const narrowed =
      audience.schoolStatuses.length > 0 ||
      audience.packageIds.length > 0 ||
      audience.schoolIds.length > 0;
    parts.push(narrowed ? "School admins (filtered)" : "All school admins");
  }
  if (audience.creators) parts.push("Tutors");
  if (audience.customEmails.length > 0) {
    parts.push(
      `${audience.customEmails.length} custom ${audience.customEmails.length === 1 ? "email" : "emails"}`,
    );
  }
  for (const group of SCHOOL_GROUPS) {
    if (audience.schoolGroups.includes(group.value)) parts.push(group.label);
  }
  return parts.length > 0 ? parts.join(" · ") : "No audience yet";
}

export const DEFAULT_AUDIENCE: Record<NewsletterScope, NewsletterAudience> = {
  platform: {
    schoolAdmins: true,
    schoolStatuses: ["ACTIVE"],
    packageIds: [],
    schoolIds: [],
    creators: false,
    customEmails: [],
    schoolGroups: [],
  },
  school: {
    schoolAdmins: false,
    schoolStatuses: [],
    packageIds: [],
    schoolIds: [],
    creators: false,
    customEmails: [],
    schoolGroups: ["GUARDIANS"],
  },
};
