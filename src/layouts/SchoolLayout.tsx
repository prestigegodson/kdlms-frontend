import {
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Fingerprint,
  Contact,
  CreditCard,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Layers,
  LifeBuoy,
  Library,
  BookOpen,
  ListChecks,
  Mail,
  MessageSquare,
  MonitorPlay,
  NotebookPen,
  Package,
  Receipt,
  Scale,
  School,
  Settings,
  ShieldCheck,
  TrendingDown,
  Users,
} from "lucide-react";
import { useEffect } from "react";
import { can, isLevelHead } from "@/auth/permissions";
import { SubscriptionBanner } from "@/features/subscription/SubscriptionBanner";
import { type NavItem, PortalShell } from "@/layouts/PortalShell";
import { useAcademicContextStore } from "@/stores/academicContextStore";
import { useAuthStore } from "@/stores/authStore";
import { NAV_GATE_MAX_AGE_MS, useRevalidateOnResume } from "@/hooks/useRevalidateOnResume";
import { useFeatureStore } from "@/stores/featureStore";
import { usePendingFeePaymentsStore } from "@/stores/pendingFeePaymentsStore";
import { usePendingLessonNotesStore } from "@/stores/pendingLessonNotesStore";
import { useSchoolBrandingStore } from "@/stores/schoolBrandingStore";
import { useSchoolSettingsStore } from "@/stores/schoolSettingsStore";
import { useTeacherScopeStore } from "@/stores/teacherScopeStore";
import { useUnreadMessagesStore } from "@/stores/unreadMessagesStore";

// Tab-bar order below `lg` follows this array, capped at 4 per role
// (NavItem.primary): both admin roles get Dashboard, Assessments, Messages,
// Students; TEACHER gets Dashboard, Assessments, Attendance, Messages;
// INVENTORY_MANAGER gets Dashboard, Students, Inventory - its whole nav.
// Attendance is deliberately not an admin primary - it's read-only for
// admins (CLAUDE.md's class-teacher-write rule), so it isn't one of their
// everyday destinations.
const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/school",
    icon: LayoutDashboard,
    primary: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER", "INVENTORY_MANAGER"],
  },
  {
    label: "Sessions & Terms",
    href: "/school/academics/sessions",
    icon: CalendarDays,
    group: "Academics",
    // Calendar setup - a TEACHER only ever needs read access to the
    // current session/term (the topbar's context chip), not this screen.
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN"],
  },
  {
    label: "Classes",
    href: "/school/academics/classes",
    icon: Layers,
    group: "Academics",
    // School-wide, not branch-scoped - see auth/permissions.ts's manageLevels.
    roles: ["SCHOOL_ADMIN"],
  },
  {
    label: "Subjects",
    href: "/school/academics/subjects",
    icon: BookOpen,
    group: "Academics",
    // Explicit, unlike most of this section, so INVENTORY_MANAGER (who has no
    // "roles" list elsewhere to fall back on) doesn't leak in via the
    // no-roles-means-everyone default.
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER"],
  },
  {
    label: "Classrooms",
    href: "/school/academics/classrooms",
    icon: Library,
    group: "Academics",
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER"],
  },
  {
    label: "Grading systems",
    href: "/school/assessments/grading",
    icon: Scale,
    group: "Academics",
    // School-wide, not branch-scoped - see auth/permissions.ts's manageGradingSystems.
    roles: ["SCHOOL_ADMIN"],
  },
  {
    label: "Period grid",
    href: "/school/timetable/periods",
    icon: Clock,
    group: "Academics",
    // School-wide, not branch-scoped, like Levels/Grading systems - plus the
    // school's Timetables package entitlement, the same hard-lockout shape
    // Messages uses. SCHOOL_ADMIN can edit (and copy from another level),
    // BRANCH_ADMIN sees it read-only - see auth/permissions.ts's
    // viewPeriodGrid/managePeriodGrid.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      const entitled = useFeatureStore.getState().timetable;
      return can.viewPeriodGrid(role, entitled);
    },
  },
  {
    label: "Timetable",
    href: "/school/timetable",
    icon: Clock,
    group: "Academics",
    // Admin (authoring) and every TEACHER (their own "My timetable"/"Class
    // timetable" tabs, TimetablePage's role fork) - see auth/permissions.ts's
    // viewTimetable, the single source of truth. `manageTimetable` narrows
    // further to who may actually write a class's grid.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      const isClassTeacher = useTeacherScopeStore.getState().capabilities?.isClassTeacher ?? false;
      const entitled = useFeatureStore.getState().timetable;
      return can.viewTimetable(role, { isClassTeacher }, entitled);
    },
  },
  {
    label: "Insights",
    href: "/school/insights",
    icon: TrendingDown,
    group: "Academics",
    // Admins, heads and teachers on a package with student insights - each sees their own slice,
    // narrowed server-side. See auth/permissions.ts's viewInsights.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      return can.viewInsights(role, useFeatureStore.getState().studentInsights);
    },
  },
  {
    label: "Lesson notes",
    href: "/school/lesson-notes",
    icon: NotebookPen,
    group: "Academics",
    // Admin (school-wide, no branch scoping - see LessonNoteAccessGuard's
    // Javadoc) and every TEACHER (class-teach or subject-teach at the
    // subject's level widens what they can view; authoring narrows further
    // to their own subject-teach assignments) - see auth/permissions.ts's
    // viewLessonNotes, the single source of truth.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      const entitled = useFeatureStore.getState().lessonNotes;
      return can.viewLessonNotes(role, entitled);
    },
    // Admin-only badge - the review queue's pending count, mirroring Messages' unread badge.
    badge: () => usePendingLessonNotesStore.getState().count,
  },
  {
    label: "CBT/Quizzes",
    href: "/school/take-home-quizzes",
    icon: ListChecks,
    group: "Academics",
    // See auth/permissions.ts's viewTakeHomeQuizzes, the single source of truth - admins (any
    // class) or a TEACHER assigned (class-teach or subject-teach) to at least one class.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      const entitled = useFeatureStore.getState().takeHomeQuiz;
      return can.viewTakeHomeQuizzes(role, entitled);
    },
  },
  {
    label: "Learning resources",
    href: "/school/learning-resources",
    icon: MonitorPlay,
    group: "Academics",
    // See auth/permissions.ts's viewLearningResources, the single source of truth - admins (any
    // class) or a TEACHER assigned (class-teach or subject-teach) to at least one class.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      const entitled = useFeatureStore.getState().onDemandLearning;
      return can.viewLearningResources(role, entitled);
    },
  },
  {
    label: "Assessments",
    href: "/school/assessments",
    icon: ClipboardCheck,
    group: "Academics",
    // Explicit `roles`, not just `primary` - INVENTORY_MANAGER has no assessment access at all.
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER"],
    primary: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER"],
  },
  {
    label: "Attendance",
    href: "/school/attendance",
    icon: ClipboardList,
    group: "Academics",
    // TEACHER-primary only - see the file-level comment above.
    primary: ["TEACHER"],
    // Both admin roles always see it (read-only for them); a TEACHER only
    // when they class-teach at least one class - see auth/permissions.ts's
    // viewAttendance, the single source of truth nav/route/in-page controls
    // all read from.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      return can.viewAttendance(role, useTeacherScopeStore.getState().capabilities);
    },
  },
  {
    label: "Reports",
    href: "/school/reports",
    icon: FileText,
    group: "Academics",
    // Same visibility as Assessments/broadsheets - admins (branch-scoped for
    // BRANCH_ADMIN), a teacher's own classes - see auth/permissions.ts's viewReports.
    // Explicit, so INVENTORY_MANAGER doesn't leak in via the no-roles default.
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER"],
  },
  {
    label: "Messages",
    href: "/school/messages",
    icon: MessageSquare,
    group: "Academics",
    primary: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER"],
    // Gated on the school's communication entitlement on top of role/scope -
    // see auth/permissions.ts's viewMessages, the single source of truth.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      const entitled = useFeatureStore.getState().communication;
      return can.viewMessages(role, useTeacherScopeStore.getState().capabilities, entitled);
    },
    badge: () => useUnreadMessagesStore.getState().count,
  },
  {
    label: "Administrators",
    href: "/school/administrators",
    icon: ShieldCheck,
    group: "People",
    // Not BRANCH_ADMIN-visible - see auth/permissions.ts's manageBranchAdmins.
    roles: ["SCHOOL_ADMIN"],
  },
  {
    label: "Teachers",
    href: "/school/academics/teachers",
    icon: Users,
    group: "People",
    // Admins, plus a Head of Level (read-only, their own levels' teachers) - see
    // auth/permissions.ts's viewTeachers.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      return can.viewTeachers(role, useTeacherScopeStore.getState().capabilities);
    },
  },
  {
    label: "Staff & clock-in",
    href: "/school/staff-attendance",
    icon: Fingerprint,
    group: "People",
    // SCHOOL_ADMIN/BRANCH_ADMIN on a package with staff clock-in - see auth/permissions.ts's
    // manageStaffAttendance.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      return can.manageStaffAttendance(role, useFeatureStore.getState().staffAttendance);
    },
  },
  {
    label: "Pupils",
    href: "/school/students",
    icon: GraduationCap,
    group: "People",
    // Explicit `roles` (unlike most of this array) - INVENTORY_MANAGER gets the read-only
    // registry (can.viewStudents/manageStudents split inside StudentsPage itself), TEACHER gets
    // their own class roster reads.
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER", "INVENTORY_MANAGER"],
    primary: ["SCHOOL_ADMIN", "BRANCH_ADMIN", "INVENTORY_MANAGER"],
  },
  {
    label: "Guardians",
    href: "/school/guardians",
    icon: Contact,
    group: "People",
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN"],
  },
  {
    label: "Branches",
    href: "/school/branches",
    icon: Building2,
    group: "Administration",
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN"],
  },
  {
    label: "School Profile",
    href: "/school/profile",
    icon: School,
    group: "Administration",
    roles: ["SCHOOL_ADMIN"],
  },
  {
    label: "School Settings",
    href: "/school/settings",
    icon: Settings,
    group: "Administration",
    // SCHOOL_ADMIN only, like School Profile - see auth/permissions.ts's manageSchoolSettings.
    roles: ["SCHOOL_ADMIN"],
  },
  {
    label: "Report Settings",
    href: "/school/reports/settings",
    icon: FileText,
    group: "Administration",
    // SCHOOL_ADMIN edits branding/level templates; BRANCH_ADMIN sees the
    // same screen read-only - see auth/permissions.ts's viewReportSettings.
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN"],
  },
  {
    label: "Newsletters",
    href: "/school/newsletters",
    icon: Mail,
    group: "Administration",
    // SCHOOL_ADMIN on a package with newsletters - see auth/permissions.ts's manageSchoolNewsletters.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      return can.manageSchoolNewsletters(role, useFeatureStore.getState().newsletters);
    },
  },
  {
    label: "Fees & Bills",
    href: "/school/billing",
    icon: Receipt,
    group: "Administration",
    // SCHOOL_ADMIN/BRANCH_ADMIN (read-only fee catalogue for BRANCH_ADMIN), gated on the
    // school's Billing package entitlement - not TEACHER, fees are not academic information the
    // class-teach/subject-teach model applies to. See auth/permissions.ts's viewBilling, the
    // single source of truth.
    visible: () => {
      const role = useAuthStore.getState().user?.role;
      const entitled = useFeatureStore.getState().billing;
      return can.viewBilling(role, entitled);
    },
    // Fee payments awaiting review (Phase 45I) - an in-app badge only, admins never get an email (D16).
    badge: () => usePendingFeePaymentsStore.getState().count,
  },
  {
    label: "Inventory",
    href: "/school/inventory",
    icon: Package,
    group: "Administration",
    // SCHOOL_ADMIN/BRANCH_ADMIN/INVENTORY_MANAGER - not TEACHER, the same billing carve-out (a
    // requisition is a staff-internal request against the school store, not academic
    // information). Deliberately ungated - no entitlement check, unlike Fees & Bills - see
    // auth/permissions.ts's viewInventory, the single source of truth.
    visible: () => can.viewInventory(useAuthStore.getState().user?.role),
    primary: ["INVENTORY_MANAGER"],
  },
  {
    label: "Subscription & billing",
    href: "/school/subscription",
    icon: CreditCard,
    group: "Administration",
    roles: ["SCHOOL_ADMIN"],
    // Paying for and renewing the school's own plan (creators.md Phase C10) - see
    // auth/permissions.ts's manageSubscriptionBilling.
    visible: () => can.manageSubscriptionBilling(useAuthStore.getState().user?.role),
  },
  {
    label: "Support",
    href: "/school/support",
    icon: LifeBuoy,
    group: "Administration",
    // Read-only for both - see auth/permissions.ts's viewSupportContact.
    roles: ["SCHOOL_ADMIN", "BRANCH_ADMIN"],
  },
];

export function SchoolLayout() {
  const role = useAuthStore((state) => state.user?.role);
  const fetchTeacherScope = useTeacherScopeStore((state) => state.fetchIfNeeded);
  // Subscribed only to force a re-render (and so PortalShell's Attendance
  // `visible()` check re-evaluates, and the context chip below picks up the
  // teacher's current term) once the async fetch below resolves - the
  // capabilities themselves are read fresh from getState() where needed.
  const teacherCapabilities = useTeacherScopeStore((state) => state.capabilities);

  const fetchAcademicContext = useAcademicContextStore((state) => state.fetchIfNeeded);
  const adminContextLabel = useAcademicContextStore((state) => state.label);

  // Readable by every role this layout admits (SCHOOL_ADMIN, BRANCH_ADMIN,
  // TEACHER - see SchoolSettingsController), unlike the role-gated fetches
  // below - a TEACHER needs allowWeekendAttendance to shape the attendance
  // date picker just as much as the admin roles need it for School Settings.
  const fetchSchoolSettings = useSchoolSettingsStore((state) => state.fetchIfNeeded);

  // Every role this layout admits needs the entitlement flags for the
  // Messages/Period grid/Lesson notes nav items' visible() checks above.
  const fetchFeatures = useFeatureStore((state) => state.fetchIfNeeded);
  // Readable by every role this layout admits, same as school settings above -
  // PortalShell's sidebar reads this to swap the wordmark for the school's logo.
  const fetchSchoolBranding = useSchoolBrandingStore((state) => state.fetchIfNeeded);
  const fetchUnreadMessages = useUnreadMessagesStore((state) => state.fetchIfNeeded);
  // Admin-only - the review-queue nav badge; a TEACHER never reviews, see
  // auth/permissions.ts's reviewLessonNotes.
  const fetchPendingLessonNotes = usePendingLessonNotesStore((state) => state.fetchIfNeeded);
  // Subscribed (return value intentionally discarded) only to force a
  // re-render - so the Messages/Period grid/Lesson notes `visible()`/`badge()`
  // closures above re-evaluate once these async fetches resolve, the same
  // reason teacherCapabilities is subscribed below. The values themselves are
  // read fresh from getState() inside those closures.
  useFeatureStore((state) => state.communication);
  useFeatureStore((state) => state.timetable);
  useFeatureStore((state) => state.lessonNotes);
  useFeatureStore((state) => state.takeHomeQuiz);
  useFeatureStore((state) => state.onDemandLearning);
  useFeatureStore((state) => state.staffAttendance);
  useFeatureStore((state) => state.studentInsights);
  useFeatureStore((state) => state.newsletters);
  useUnreadMessagesStore((state) => state.count);
  usePendingLessonNotesStore((state) => state.count);
  usePendingFeePaymentsStore((state) => state.count);
  const fetchPendingFeePayments = usePendingFeePaymentsStore((state) => state.fetchIfNeeded);
  const billingEntitled = useFeatureStore((state) => state.billing);

  useEffect(() => {
    if (role === "TEACHER") {
      fetchTeacherScope();
      fetchUnreadMessages("TEACHER");
      // The topbar chip still reads currentTermName from teacherScopeStore's
      // capabilities (below) - this fetch is for the ids (currentTermId in
      // particular) capabilities doesn't carry, needed by SubjectsPage's
      // row actions to build a one-hop "New quiz" link.
      fetchAcademicContext();
    } else if (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN") {
      fetchAcademicContext();
      fetchPendingLessonNotes();
    }
    // INVENTORY_MANAGER matches neither branch, deliberately - it has no academic context, no
    // teacher scope, and no lesson-note/message badges to fetch; only the school-wide calls below
    // (settings/features/branding) run for it.
    fetchSchoolSettings();
    fetchFeatures();
    fetchSchoolBranding();
  }, [
    role,
    fetchTeacherScope,
    fetchAcademicContext,
    fetchSchoolSettings,
    fetchFeatures,
    fetchSchoolBranding,
    fetchUnreadMessages,
    fetchPendingLessonNotes,
  ]);

  // Heals a nav-gate fetch that failed while the tab was asleep (and picks up entitlement changes)
  // - see useRevalidateOnResume. revalidate() is a no-op for a store that was never fetched.
  useRevalidateOnResume(() => {
    useFeatureStore.getState().revalidate(NAV_GATE_MAX_AGE_MS);
    useTeacherScopeStore.getState().revalidate(NAV_GATE_MAX_AGE_MS);
  });

  // The fee-payments badge waits for the entitlement flags - an unentitled school's count would
  // only ever 403 (full lockout, D1).
  const canManageFeePayments = can.manageFeePayments(role, billingEntitled);
  useEffect(() => {
    if (canManageFeePayments) {
      fetchPendingFeePayments();
    }
  }, [canManageFeePayments, fetchPendingFeePayments]);

  // A Head of Level reviews their own levels' lesson notes, so they get the admin review badge too -
  // known only once their capabilities have loaded, hence a separate effect from the role switch above.
  const levelHead = isLevelHead(role, teacherCapabilities);
  useEffect(() => {
    if (levelHead) {
      fetchPendingLessonNotes();
    }
  }, [levelHead, fetchPendingLessonNotes]);

  const contextLabel =
    role === "TEACHER"
      ? (teacherCapabilities?.currentTermName ??
        (teacherCapabilities?.currentTermNumber
          ? `Term ${teacherCapabilities.currentTermNumber}`
          : null))
      : adminContextLabel;

  return (
    <PortalShell
      portalName="School"
      navItems={NAV_ITEMS}
      contextLabel={contextLabel ?? undefined}
      banner={<SubscriptionBanner />}
      // Academics holds the everyday teaching/records screens (classes,
      // assessments, attendance, messages); People and Administration are
      // setup surfaces visited far less often, so they start collapsed -
      // see PortalShell's collapsible sidebar groups.
      defaultOpenGroups={["Academics"]}
    />
  );
}
