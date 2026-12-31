import {
  BookOpen,
  Bot,
  Building2,
  ClipboardList,
  CreditCard,
  FileText,
  GraduationCap,
  HardDrive,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Package,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { type AdminPermission, hasAdminPermission } from "@/auth/adminPermissions";
import type { NavItem } from "@/layouts/PortalShell";
import { type AuthenticatedUser, useAuthStore } from "@/stores/authStore";
import { useContactEnquiriesUnreadStore } from "@/stores/contactEnquiriesUnreadStore";

interface AdminPage extends NavItem {
  permission: AdminPermission;
}

// Only the first four are tab-bar primary (MobileTabBar caps at 4), so the rest live in the drawer
// behind "More" below `lg`.
const PAGES: AdminPage[] = [
  {
    label: "Dashboard",
    href: "/admin",
    icon: LayoutDashboard,
    primary: ["SYSTEM_ADMIN"],
    permission: "DASHBOARD_VIEW",
  },
  {
    label: "Schools",
    href: "/admin/schools",
    icon: Building2,
    primary: ["SYSTEM_ADMIN"],
    permission: "SCHOOL_VIEW",
  },
  {
    label: "Packages",
    href: "/admin/packages",
    icon: Package,
    primary: ["SYSTEM_ADMIN"],
    permission: "PACKAGE_VIEW",
  },
  {
    label: "Result Templates",
    href: "/admin/templates",
    icon: FileText,
    primary: ["SYSTEM_ADMIN"],
    permission: "RESULT_TEMPLATE_VIEW",
  },
  { label: "Tutors", href: "/admin/tutors", icon: GraduationCap, permission: "TUTOR_VIEW" },
  {
    label: "Subjects & Exams",
    href: "/admin/teaching-catalog",
    icon: BookOpen,
    permission: "EXAM_CATALOG_VIEW",
  },
  {
    label: "Mock Exams",
    href: "/admin/mock-exams",
    icon: ClipboardList,
    permission: "MOCK_EXAM_VIEW",
  },
  {
    // Normally reached from Mock Exams, so listed only for someone who can't open that page.
    label: "Mock Exam Packages",
    href: "/admin/mock-exams/packages",
    icon: ClipboardList,
    permission: "MOCK_EXAM_PACKAGE_VIEW",
    visible: () => !hasAdminPermission(useAuthStore.getState().user, "MOCK_EXAM_VIEW"),
  },
  {
    label: "Enquiries",
    href: "/admin/enquiries",
    icon: Inbox,
    permission: "ENQUIRY_VIEW",
    // "Contact us" enquiries from the public website that nobody has opened yet.
    badge: () => useContactEnquiriesUnreadStore.getState().count,
  },
  { label: "Newsletters", href: "/admin/newsletters", icon: Mail, permission: "NEWSLETTER_VIEW" },
  { label: "Payments", href: "/admin/payments", icon: CreditCard, permission: "PAYMENT_VIEW" },
  { label: "Coupons", href: "/admin/coupons", icon: Ticket, permission: "COUPON_VIEW" },
  {
    label: "Support Contact",
    href: "/admin/support",
    icon: LifeBuoy,
    permission: "SUPPORT_CONTACT_VIEW",
  },
  { label: "AI", href: "/admin/ai", icon: Bot, permission: "AI_SETTINGS_VIEW" },
  { label: "Storage", href: "/admin/storage", icon: HardDrive, permission: "STORAGE_VIEW" },
  {
    label: "System Admins",
    href: "/admin/system-admins",
    icon: ShieldCheck,
    permission: "ADMIN_VIEW",
  },
];

export const SYSTEM_ADMIN_NAV: NavItem[] = PAGES.map(({ permission, visible, ...item }) => ({
  ...item,
  visible: () =>
    hasAdminPermission(useAuthStore.getState().user, permission) && (visible?.() ?? true),
}));

/** Where to send an admin who can't open the page they asked for; undefined if they can open none. */
export function firstAdminPage(user: AuthenticatedUser | null): string | undefined {
  return PAGES.find(({ permission }) => hasAdminPermission(user, permission))?.href;
}
