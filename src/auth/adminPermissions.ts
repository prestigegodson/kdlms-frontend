import type { Role } from "@/api/types";

/** Mirrors backend shared.domain.AdminPermission. */
export const ADMIN_PERMISSIONS = [
  "DASHBOARD_VIEW",
  "SCHOOL_VIEW",
  "SCHOOL_MANAGE",
  "SCHOOL_STATUS_CHANGE",
  "SCHOOL_USER_VIEW",
  "SCHOOL_USER_MANAGE",
  "SCHOOL_USER_PASSWORD_RESET",
  "USER_IMPERSONATE",
  "SCHOOL_SUBSCRIPTION_VIEW",
  "SCHOOL_SUBSCRIPTION_MANAGE",
  "SCHOOL_FEATURE_GRANT_MANAGE",
  "PACKAGE_VIEW",
  "PACKAGE_MANAGE",
  "RESULT_TEMPLATE_VIEW",
  "RESULT_TEMPLATE_MANAGE",
  "RESULT_TEMPLATE_PUBLISH",
  "TUTOR_VIEW",
  "TUTOR_MANAGE",
  "TUTOR_DELETE",
  "TUTOR_CURRENCY_VIEW",
  "TUTOR_CURRENCY_MANAGE",
  "EXAM_CATALOG_VIEW",
  "EXAM_CATALOG_MANAGE",
  "EXAM_CATALOG_REVIEW",
  "MOCK_EXAM_VIEW",
  "MOCK_EXAM_CONTENT_MANAGE",
  "MOCK_EXAM_MANAGE",
  "MOCK_EXAM_PUBLISH",
  "MOCK_EXAM_PACKAGE_VIEW",
  "MOCK_EXAM_PACKAGE_MANAGE",
  "PAYMENT_VIEW",
  "PAYMENT_RETRY",
  "COUPON_VIEW",
  "COUPON_MANAGE",
  "ENQUIRY_VIEW",
  "ENQUIRY_MANAGE",
  "ENQUIRY_DELETE",
  "NEWSLETTER_VIEW",
  "NEWSLETTER_MANAGE",
  "NEWSLETTER_SEND",
  "SUPPORT_CONTACT_VIEW",
  "SUPPORT_CONTACT_MANAGE",
  "AI_SETTINGS_VIEW",
  "AI_SETTINGS_MANAGE",
  "STORAGE_VIEW",
  "STORAGE_TIERING_RUN",
  "AUDIT_LOG_VIEW",
  "ADMIN_VIEW",
  "ADMIN_MANAGE",
  "ADMIN_ROLE_MANAGE",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

/**
 * Whether a system admin's role includes `permission`. Always false for every other role. The server
 * checks the same permission on each request; this only decides what to offer.
 */
export function hasAdminPermission(
  user: { role: Role; adminPermissions?: AdminPermission[] } | null,
  permission: AdminPermission,
): boolean {
  return user?.role === "SYSTEM_ADMIN" && (user.adminPermissions?.includes(permission) ?? false);
}
