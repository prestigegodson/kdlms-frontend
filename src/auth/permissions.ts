import type { Role } from "@/api/types";

/** The subset of a TEACHER's assignment shape that gates UI - see stores/teacherScopeStore.ts. */
export interface TeacherScope {
  isClassTeacher: boolean;
  /** Levels this TEACHER heads (Head of Level) - absent/empty for an ordinary teacher. */
  headOfLevelIds?: string[];
}

/**
 * A Head of Level: a TEACHER assigned to one or more levels of their own
 * branch, with BRANCH_ADMIN-equivalent academic access narrowed to those
 * levels. Not a role of its own - the JWT still says TEACHER - so every
 * academic admin check below admits it through the caller's TeacherScope.
 * The level narrowing itself is server-side; this only decides which
 * controls to offer.
 */
export function isLevelHead(
  role: Role | undefined,
  scope: TeacherScope | null | undefined,
): boolean {
  return role === "TEACHER" && (scope?.headOfLevelIds?.length ?? 0) > 0;
}

/** SCHOOL_ADMIN, BRANCH_ADMIN, or a Head of Level - admin-shaped reach over (some of) the academic section. */
function isAcademicAdmin(role: Role | undefined, scope: TeacherScope | null | undefined): boolean {
  return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || isLevelHead(role, scope);
}

/**
 * Single source of truth for what each role may see and do across the
 * School and Guardian portals - nav items (layouts/SchoolLayout.tsx,
 * layouts/GuardianLayout.tsx), route guards (routes/index.tsx), and in-page
 * controls all read from here instead of repeating `role === "..."`
 * comparisons, so the three can't drift apart. Mirrors the role capability
 * matrix in CLAUDE.md's Roles section.
 */
export const can = {
  /**
   * Class/subject/teacher-assignment writes - SCHOOL_ADMIN and BRANCH_ADMIN, plus a Head of Level
   * for their own levels (pass `scope`). Sessions & terms stay admin-only - see `manageSessions`.
   */
  manageAcademics(role: Role | undefined, scope: TeacherScope | null = null): boolean {
    return isAcademicAdmin(role, scope);
  },

  /** Sessions & terms writes - SCHOOL_ADMIN and BRANCH_ADMIN only; a Head of Level reads them like any TEACHER. */
  manageSessions(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * The admin subject/subject-group catalogue (all subjects of a level, plus
   * group management). A TEACHER never sees this - they get "My Subjects"
   * instead, scoped to their own assignments (see api/me.ts).
   */
  viewSubjectCatalogue(role: Role | undefined, scope: TeacherScope | null = null): boolean {
    return isAcademicAdmin(role, scope);
  },

  /** The teacher directory (create/list teacher accounts) - not TEACHER-visible. */
  manageTeachers(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /** Reading the teacher directory - admins, plus a Head of Level (read-only, their own levels' teachers). */
  viewTeachers(role: Role | undefined, scope: TeacherScope | null = null): boolean {
    return isAcademicAdmin(role, scope);
  },

  /** Making a TEACHER Head of Level for one or more levels - SCHOOL_ADMIN only. */
  manageLevelHeads(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /** Branch management - SCHOOL_ADMIN only (a BRANCH_ADMIN is confined to their own branch, not branch admin itself). */
  manageBranches(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Provisioning and managing the school's BRANCH_ADMIN accounts - SCHOOL_ADMIN
   * only, narrower than `manageTeachers`: a BRANCH_ADMIN can't mint a peer.
   * Mirrors `manageBranches`.
   */
  manageBranchAdmins(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Whether this role picks a branch via a Branch filter (Assessments,
   * Attendance, Reports, Messages, Teachers) rather than having one derived
   * from their token - SCHOOL_ADMIN only. A BRANCH_ADMIN/TEACHER is always
   * confined to their own branch server-side, so no control renders for
   * them - see features/branches/useBranchScope.ts.
   */
  selectBranch(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /** Level rename/reorder/add/archive/delete - SCHOOL_ADMIN only, since levels are school-wide, not branch-scoped. */
  manageLevels(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Permanently deleting a subject - SCHOOL_ADMIN only, unlike the rest of
   * the catalogue's writes (`manageAcademics` covers create/edit/activate/
   * deactivate for SCHOOL_ADMIN and BRANCH_ADMIN alike). Mirrors `manageLevels`.
   */
  deleteSubjects(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Both admin roles always see attendance (read-only for them); a TEACHER
   * only when they class-teach at least one class - a subject-teacher-only
   * account has no attendance to view.
   */
  viewAttendance(role: Role | undefined, scope: TeacherScope | null): boolean {
    if (isAcademicAdmin(role, scope)) {
      return true;
    }
    return role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * Staff roster and biometric clock-in (Phase 46) - SCHOOL_ADMIN for every branch, BRANCH_ADMIN for
   * their own, and only on a package with `staffAttendance`. A Head of Level gets nothing here: it's
   * HR, not academics.
   */
  manageStaffAttendance(role: Role | undefined, entitled: boolean): boolean {
    return entitled && (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN");
  },

  /**
   * Student insights (insights Phase I4) - SCHOOL_ADMIN, BRANCH_ADMIN and TEACHER (a Head of Level
   * is a TEACHER) on a package with `studentInsights`. The slice each one sees is decided server-side
   * by `InsightsAccessGuard` (school-wide, branch, headed levels, assigned classes).
   */
  viewInsights(role: Role | undefined, entitled: boolean): boolean {
    return entitled && (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER");
  },

  /**
   * "Recompute now" on a class's insights - SCHOOL_ADMIN/BRANCH_ADMIN only, mirroring
   * `POST /api/v1/insights/classes/{id}/recompute`'s allow-list. A Head of Level can read but not
   * trigger a recompute.
   */
  recomputeInsights(role: Role | undefined, entitled: boolean): boolean {
    return entitled && (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN");
  },

  /** Insight thresholds are school-wide config - SCHOOL_ADMIN only, like `PUT /api/v1/insights/settings`. */
  manageInsightSettings(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "SCHOOL_ADMIN";
  },

  /** Only a class teacher marks/edits attendance - admins are read-only, even SCHOOL_ADMIN. */
  markAttendance(role: Role | undefined, scope: TeacherScope | null): boolean {
    return role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * Register/edit/graduate/withdraw students, photo, same-session transfer, and selective-subject
   * edits on the profile - SCHOOL_ADMIN and BRANCH_ADMIN only. A Head of Level's student access is
   * read-only (see `viewStudentProfile`).
   */
  manageStudents(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Opening a student's full profile (StudentDetailPage) - SCHOOL_ADMIN, BRANCH_ADMIN, and a Head
   * of Level for their own levels' students, read-only for the head (every write is `manageStudents`).
   */
  viewStudentProfile(role: Role | undefined, scope: TeacherScope | null = null): boolean {
    return isAcademicAdmin(role, scope);
  },

  /** Editing a student's medical & emergency details - SCHOOL_ADMIN and BRANCH_ADMIN only (read-only for a Head of Level). */
  manageStudentMedical(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Deleting a student - SCHOOL_ADMIN and BRANCH_ADMIN (own branch) only, never a Head of Level.
   * The server decides per student (`GET /api/v1/students/{id}/deletion-eligibility`): a record-free
   * registration is hard-deleted, anyone else is soft-deleted. Also gates restoring a soft-deleted
   * student and the registry's "Deleted" status filter.
   */
  deleteStudents(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * The student registry (registration + browsing). A TEACHER gets their own
   * read-only class roster instead, via `GET /api/v1/me/classes/{id}/students`.
   * An INVENTORY_MANAGER gets the same read-only registry browsing as a
   * TEACHER - the only student access that role has (see `manageStudents`,
   * which is SCHOOL_ADMIN/BRANCH_ADMIN-only, so registration/edit/medical/
   * guardians/transfer stay hidden).
   */
  viewStudents(role: Role | undefined): boolean {
    return (
      role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER" || role === "INVENTORY_MANAGER"
    );
  },

  /** Bulk promotion and search-and-place - SCHOOL_ADMIN and BRANCH_ADMIN only, never a Head of Level. */
  managePromotions(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /** Guardian provisioning and ward linking - not TEACHER-visible. */
  manageGuardians(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Deleting a guardian's profile at this school - SCHOOL_ADMIN and BRANCH_ADMIN (guardians with a
   * ward in their own branch). The server decides per guardian whether it's still deletable
   * (`GET /api/v1/guardians/{id}/deletion-eligibility`) - refused once they've submitted a fee payment.
   */
  deleteGuardians(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Registering students for a selective subject - both admin roles plus a
   * TEACHER who class-teaches at least one class (mirrors `markAttendance`'s
   * scoping; a subject-teacher-only account gets nothing). A Head of Level's
   * headship never counts - only their own class-teacher assignment does. The real
   * per-student/per-class scoping is still enforced server-side - this only
   * gates whether the UI offers the control at all.
   */
  manageStudentSubjects(role: Role | undefined, scope: TeacherScope | null): boolean {
    if (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN") {
      return true;
    }
    return role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * Provision/reset/revoke a student's portal login, individually or in bulk for a whole
   * class - SCHOOL_ADMIN, BRANCH_ADMIN, and a TEACHER who class-teaches at least one class
   * (the `manageStudentSubjects` scoping; a subject-teacher-only account gets nothing, and a Head
   * of Level's headship never counts). Gated
   * on the school's Student logins entitlement, the same full-lockout shape
   * Messages/Timetable/Lesson notes use. The real per-student/per-class scoping is still
   * enforced server-side - this only gates whether the UI offers the control at all.
   */
  manageStudentLogins(role: Role | undefined, scope: TeacherScope | null, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    if (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN") {
      return true;
    }
    return role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * The school dashboard's upcoming-birthdays card - admins school/branch-wide,
   * a TEACHER only if they class-teach at least one class (mirrors
   * `markAttendance`'s scoping; a subject-teacher-only account gets nothing).
   */
  viewBirthdays(role: Role | undefined, scope: TeacherScope | null): boolean {
    if (isAcademicAdmin(role, scope)) {
      return true;
    }
    return role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * The class detail page's own "Upcoming birthdays" section - as
   * {@link viewBirthdays}, but for one specific class, where the caller
   * already knows whether they're *that* class's class teacher
   * (`isClassTeacherOfThisClass`) rather than relying on the coarser
   * `TeacherScope.isClassTeacher` (true if they class-teach *any* class). A
   * subject-teacher-only account on this class must not see the section -
   * the server 404s the same request, so this only keeps the UI from
   * offering a control that would fail.
   */
  viewClassBirthdays(role: Role | undefined, isClassTeacherOfThisClass: boolean): boolean {
    if (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN") {
      return true;
    }
    return role === "TEACHER" && isClassTeacherOfThisClass;
  },

  /** Per-level grading system configuration - SCHOOL_ADMIN only, school-wide like levels themselves. */
  manageGradingSystems(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Score/rating entry - TEACHER only, no admin correction path (mirrors markAttendance). A Head
   * of Level is a TEACHER, so this admits them too; the server lets them record any subject of a
   * class at the levels they head.
   */
  recordAssessments(role: Role | undefined): boolean {
    return role === "TEACHER";
  },

  /** Computed results - admins read-only (their own branch for BRANCH_ADMIN), teacher's own classes. The broadsheet itself is narrower: see viewBroadsheet. */
  viewResults(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * The whole-class broadsheet (with CSV download and print) - admins, or a
   * TEACHER who class-teaches/assists at least one class. A subject-only
   * teacher is left out because it exposes every subject's scores; the
   * per-class check is server-side (AssessmentAccessGuard.requireBroadsheetVisible).
   */
  viewBroadsheet(role: Role | undefined, scope: TeacherScope | null): boolean {
    if (isAcademicAdmin(role, scope)) {
      return true;
    }
    return role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * ClassDetailPage's "See all reports" - academic admins, or the class/assistant
   * teacher of that class. Mirrors viewBroadsheet per class, since the Reports
   * page's roster is the broadsheet (a subject-only teacher couldn't load it).
   */
  viewClassReports(role: Role | undefined, scope: TeacherScope | null, isClassTeacherOfThisClass: boolean): boolean {
    return isAcademicAdmin(role, scope) || (role === "TEACHER" && isClassTeacherOfThisClass);
  },

  /**
   * Writing a class's holistic term remark - the class teacher (or a Head
   * of Level, for classes at their levels), not every
   * recordAssessments-eligible teacher: narrower than recordAssessments'
   * class-teach ∪ subject-teach union (mirrors markAttendance's scoping). A
   * subject-teacher-only TEACHER can still read the sheet - RemarksEntryGrid
   * renders it read-only for them based on the server's own
   * `classTeacherEditable` flag, not this check.
   */
  recordRemarks(role: Role | undefined, scope: TeacherScope | null): boolean {
    return role === "TEACHER" && ((scope?.isClassTeacher ?? false) || isLevelHead(role, scope));
  },

  /**
   * Writing the separate principal remark - SCHOOL_ADMIN/BRANCH_ADMIN only,
   * the one deliberate admin-write exception to assessment's usual
   * teacher-write/admin-read shape (see CLAUDE.md's Domain Rules:
   * `principal_remark` is a physically separate column a teacher can never
   * write, and an admin can never edit the teacher's half).
   */
  recordPrincipalRemark(role: Role | undefined, scope: TeacherScope | null = null): boolean {
    return isAcademicAdmin(role, scope);
  },

  /** The guardian-visibility publication gate - SCHOOL_ADMIN and BRANCH_ADMIN, plus a Head of Level for their levels. */
  publishResults(role: Role | undefined, scope: TeacherScope | null = null): boolean {
    return isAcademicAdmin(role, scope);
  },

  /** An education creator's own business profile (creators.md Phase C1) - the CREATOR themselves only. */
  manageCreatorProfile(role: Role | undefined): boolean {
    return role === "CREATOR";
  },

  /**
   * A tutor's Join requests inbox - requests visitors send from their public profile page. The
   * CREATOR only, on every plan.
   */
  manageJoinRequests(role: Role | undefined): boolean {
    return role === "CREATOR";
  },

  /** An education creator's own virtual classes, schedules and sessions (creators.md Phase C4) - the CREATOR only. */
  manageVirtualClasses(role: Role | undefined): boolean {
    return role === "CREATOR";
  },

  /**
   * Paying for the tenant's own KDLMS plan through Paystack - checkout, auto-renewal, payment
   * history (creators.md Phase C8). The server accepts a CREATOR or a SCHOOL_ADMIN; the school's own
   * billing page arrives in Phase C10, so only the creator portal links to it so far.
   */
  manageSubscriptionBilling(role: Role | undefined): boolean {
    return role === "CREATOR" || role === "SCHOOL_ADMIN";
  },

  /** Every tenant's Paystack payments, platform-wide (creators.md Phase C8) - the SYSTEM_ADMIN only. */
  viewPlatformPayments(role: Role | undefined): boolean {
    return role === "SYSTEM_ADMIN";
  },

  /** An education creator's learner roster and class enrollments (creators.md Phase C5) - the CREATOR only. */
  manageLearners(role: Role | undefined): boolean {
    return role === "CREATOR";
  },

  /**
   * Entering a virtual class's live session (creators.md Phase C6) - the class's CREATOR, an
   * enrolled LEARNER, or a GUARDIAN of an enrolled learner as an observer. The server decides
   * which sessions; this only gates the live room route.
   */
  joinLiveSession(role: Role | undefined): boolean {
    return role === "CREATOR" || role === "LEARNER" || role === "GUARDIAN";
  },

  /** Whether a live session's participant may publish camera/mic - a guardian only watches (creators.md §7.3). */
  publishInLiveSession(role: Role | undefined): boolean {
    return role === "CREATOR" || role === "LEARNER";
  },

  /** The learner portal (creators.md Phase C5) - a LEARNER's own online classes across every creator. */
  viewLearnerPortal(role: Role | undefined): boolean {
    return role === "LEARNER";
  },

  /** The learner portal's Mock exams page - the LEARNER only. */
  viewMockExams(role: Role | undefined): boolean {
    return role === "LEARNER";
  },

  /**
   * The guardian portal's Online classes item (creators.md Phase C5) - a GUARDIAN who follows a
   * learner in an education creator's classes (`/api/v1/me/features`' `onlineClasses`).
   */
  viewOnlineClasses(role: Role | undefined, onlineClasses: boolean): boolean {
    return role === "GUARDIAN" && onlineClasses;
  },

  /**
   * Creators' class messaging (creators.md Phase C11): a CREATOR whose plan includes messaging, a
   * LEARNER (each tutor's plan is checked per class by the server, and unentitled ones simply don't
   * list), or a GUARDIAN following a creator's learner (`entitled` = their `onlineClasses` flag).
   */
  viewClassMessages(role: Role | undefined, entitled: boolean): boolean {
    if (role === "LEARNER") {
      return true;
    }
    return (role === "CREATOR" || role === "GUARDIAN") && entitled;
  },

  /**
   * Creators' class lesson notes (creators.md Phase C12): a CREATOR whose plan includes lesson
   * notes, a LEARNER (each tutor's plan is checked per class by the server), or a GUARDIAN
   * following a creator's learner (`entitled` = their `onlineClasses` flag).
   */
  viewClassLessonNotes(role: Role | undefined, entitled: boolean): boolean {
    if (role === "LEARNER") {
      return true;
    }
    return (role === "CREATOR" || role === "GUARDIAN") && entitled;
  },

  /** Writing class lesson notes - the class's own CREATOR only, while the plan includes them (Phase C12). */
  authorClassLessonNotes(role: Role | undefined, entitled: boolean): boolean {
    return role === "CREATOR" && entitled;
  },

  /**
   * Creators' class quizzes (creators.md Phase C13): a CREATOR whose plan includes take-home quizzes,
   * a LEARNER (each tutor's plan is checked per class by the server), or a GUARDIAN following a
   * creator's learner (`entitled` = their `onlineClasses` flag) - who reads released results only.
   */
  viewClassQuizzes(role: Role | undefined, entitled: boolean): boolean {
    if (role === "LEARNER") {
      return true;
    }
    return (role === "CREATOR" || role === "GUARDIAN") && entitled;
  },

  /** Authoring class quizzes and managing their results - the class's own CREATOR only, while the plan includes them (Phase C13). */
  authorClassQuizzes(role: Role | undefined, entitled: boolean): boolean {
    return role === "CREATOR" && entitled;
  },

  /** Taking a class quiz - the LEARNER alone; a guardian only reads released results (Phase C13). */
  takeClassQuizzes(role: Role | undefined): boolean {
    return role === "LEARNER";
  },

  /**
   * Creators' class learning resources (creators.md Phase C14): a CREATOR whose plan includes on-demand
   * learning, a LEARNER (each tutor's plan is checked per class by the server), or a GUARDIAN
   * following a creator's learner (`entitled` = their `onlineClasses` flag) - who reads only.
   */
  viewClassResources(role: Role | undefined, entitled: boolean): boolean {
    if (role === "LEARNER") {
      return true;
    }
    return (role === "CREATOR" || role === "GUARDIAN") && entitled;
  },

  /** Authoring class learning resources - the class's own CREATOR only, while the plan includes them (Phase C14). */
  authorClassResources(role: Role | undefined, entitled: boolean): boolean {
    return role === "CREATOR" && entitled;
  },

  /** Authoring audio/video class resources - additionally needs the plan's `learningMedia` (Phase C14). */
  authorClassMedia(role: Role | undefined, mediaEntitled: boolean): boolean {
    return role === "CREATOR" && mediaEntitled;
  },

  /** Marking a class resource done and saving a resume position - the LEARNER alone; a guardian only reads (Phase C14). */
  trackClassResources(role: Role | undefined): boolean {
    return role === "LEARNER";
  },

  /** A class-wide announcement - the class's CREATOR only (creators.md Phase C11). */
  announceToClass(role: Role | undefined): boolean {
    return role === "CREATOR";
  },

  /** Designing master result templates on the layout canvas - SYSTEM_ADMIN only, outside tenant scope entirely. */
  manageResultTemplates(role: Role | undefined): boolean {
    return role === "SYSTEM_ADMIN";
  },

  /** A school's result-report branding and per-level template assignment - SCHOOL_ADMIN only (BRANCH_ADMIN is read-only, via viewReportSettings). */
  manageReportSettings(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /**
   * School-wide operational policy toggles (currently just weekend
   * attendance) - SCHOOL_ADMIN only, like manageLevels/manageGradingSystems.
   * BRANCH_ADMIN and TEACHER can still read the underlying flag (see
   * schoolSettingsStore, which the attendance date picker relies on) - this
   * gate is only for the School Settings screen itself.
   */
  manageSchoolSettings(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /** Read-only view of a school's report settings/level-template assignments - SCHOOL_ADMIN and BRANCH_ADMIN. */
  viewReportSettings(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /** Report preview/PDF download - same visibility as viewResults: admins (branch-scoped for BRANCH_ADMIN), a teacher's own classes. */
  viewReports(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * The guardian portal (wards, published results, attendance, report
   * download) - GUARDIAN only. Deliberately not `viewResults`/`viewReports`
   * reused here: those gate the staff broadsheet/report screens and
   * exclude GUARDIAN by design (a guardian's own results/report reads are
   * ward-scoped and publication-gated, an entirely separate backend path).
   */
  viewWards(role: Role | undefined): boolean {
    return role === "GUARDIAN";
  },

  /**
   * The home-school communication log - gated on the school's subscription
   * entitlement (see stores/featureStore.ts) on top of role, since this is
   * the one feature that's actually turned off for an unentitled school
   * rather than merely dormant. SCHOOL_ADMIN/BRANCH_ADMIN always see it
   * read-only; a TEACHER only when they class-teach at least one class
   * (mirrors `viewAttendance`'s scoping - a subject-teacher-only account has
   * no communication log either); a GUARDIAN always sees their own wards'.
   */
  viewMessages(role: Role | undefined, scope: TeacherScope | null, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    if (isAcademicAdmin(role, scope) || role === "GUARDIAN") {
      return true;
    }
    return role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * Starting a new thread (single-student note or whole-class broadcast) -
   * the class teacher only, mirrors `markAttendance`. A GUARDIAN may reply
   * to an existing thread (server-derived per-thread via `ThreadView.canReply`,
   * not a blanket permission here) but never starts one.
   */
  composeMessages(role: Role | undefined, scope: TeacherScope | null, entitled: boolean): boolean {
    return entitled && role === "TEACHER" && (scope?.isClassTeacher ?? false);
  },

  /**
   * A guardian's own communication-thread-started email opt-out - GUARDIAN
   * only, and only relevant while the school's communication entitlement is
   * on (the page controls email for a feature the guardian can otherwise see
   * nothing of). A SCHOOL_ADMIN/BRANCH_ADMIN sets the same flag on a
   * guardian's behalf from the guardian edit form instead - see
   * `manageGuardians`.
   */
  manageMyNotifications(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "GUARDIAN";
  },

  /**
   * Editing a level's period grid, and copying one level's grid onto
   * another - SCHOOL_ADMIN only, school-wide like levels and grading
   * systems themselves (mirrors `manageGradingSystems`). Gated on the
   * school's Timetables package entitlement (see stores/featureStore.ts) on
   * top of role, the same hard-lockout shape `viewMessages`/`composeMessages`
   * use for communication - full lockout on downgrade, reads included, not
   * merely dormant.
   */
  managePeriodGrid(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "SCHOOL_ADMIN";
  },

  /**
   * Seeing a level's period grid at all - SCHOOL_ADMIN (who can also edit,
   * via `managePeriodGrid`) or BRANCH_ADMIN read-only, mirroring the
   * `viewReportSettings`/`manageReportSettings` pair. The GET endpoints have
   * always allowed BRANCH_ADMIN; this is what actually surfaces the page for
   * them. Gated on the Timetables entitlement, the same full-lockout shape
   * every other check in this module uses.
   */
  viewPeriodGrid(role: Role | undefined, entitled: boolean): boolean {
    return entitled && (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN");
  },

  /**
   * Filling/editing a class's weekly timetable - SCHOOL_ADMIN/BRANCH_ADMIN
   * (own branch) only, no teacher write path at all (see CLAUDE.md's Roles
   * table - unlike attendance, there's no class-teacher-write shape here).
   * Gated on the school's Timetables package entitlement, the same
   * full-lockout shape `managePeriodGrid` uses. Pulled forward from Phase
   * 12D (which adds the teacher/guardian read views and the matching
   * `viewTimetable` check) so the Phase 12C authoring screen is reachable
   * and verifiable end-to-end - the same call `managePeriodGrid` made in
   * Phase 12B.
   */
  manageTimetable(role: Role | undefined, entitled: boolean, scope: TeacherScope | null = null): boolean {
    return entitled && isAcademicAdmin(role, scope);
  },

  /**
   * Seeing a timetable at all - SCHOOL_ADMIN/BRANCH_ADMIN (the authoring
   * screen, `manageTimetable` narrows further to who may write), GUARDIAN
   * (their ward's class grid, Phase 12E), or any TEACHER, class-teacher or
   * subject-teacher-only alike - unlike `viewAttendance`, a subject-teacher-
   * only account still has periods of their own to see on the "My timetable"
   * tab, so `scope` isn't consulted here; it's `TeacherTimetablePanel` that
   * uses `scope?.isClassTeacher` to decide whether the second "Class
   * timetable" tab renders at all. Gated on the Timetables entitlement, the
   * same full-lockout shape every other check in this module uses.
   */
  viewTimetable(role: Role | undefined, _scope: TeacherScope | null, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return (
      role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "GUARDIAN" || role === "TEACHER"
    );
  },

  /**
   * Seeing the lesson-notes week grid / an individual note - staff
   * (school-wide, no branch scoping: a lesson note is keyed on
   * subject+level+term+week, and levels/subjects are school-wide constructs
   * here, the same reason `viewPeriodGrid`/`managePeriodGrid` give
   * BRANCH_ADMIN unscoped access) or a TEACHER assigned (class-teach or
   * subject-teach) at that subject's level - the backend
   * `LessonNoteAccessGuard.requireVisible` union. Gated on the school's
   * Lesson notes entitlement, the same full-lockout shape Messages/Timetable
   * use.
   */
  viewLessonNotes(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Authoring/editing a lesson note - admins (any), or a TEACHER who
   * subject-teaches that subject specifically (narrower than
   * `viewLessonNotes` - a class teacher who doesn't teach the subject can't
   * author its note, per CLAUDE.md's Domain Rules). The frontend can't
   * evaluate the subject-teach narrowing itself (it needs server data), so
   * this only gates route/nav visibility; the editor's actual save is
   * additionally enforced server-side by `LessonNoteAccessGuard.requireAuthorable`.
   */
  authorLessonNotes(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Reviewing a lesson note (approve/reject/reopen) and browsing the review queue - admins only,
   * mirroring the backend `LessonNoteAccessGuard.requireReviewable`'s narrower-than-`authorLessonNotes`
   * shape: a subject's own subject teacher may write and see the note but never review it, even
   * their own.
   */
  reviewLessonNotes(role: Role | undefined, entitled: boolean, scope: TeacherScope | null = null): boolean {
    if (!entitled) {
      return false;
    }
    return isAcademicAdmin(role, scope);
  },

  /**
   * Showing the "Generate with AI" button on the lesson-note editor - the same role set as
   * `authorLessonNotes` (only someone who can write a note has any use for a draft to review), but
   * gated on the school's separate `aiLessonNotes` entitlement rather than the base `lessonNotes`
   * one, per CLAUDE.md: a school can hold Lesson notes without AI lesson notes. The backend layers
   * its own per-school monthly quota on top of this, which the frontend can't evaluate - a school
   * that's simply exhausted its quota for the month still sees this button and gets a clean refusal
   * from the generate call itself.
   */
  generateLessonNotesWithAi(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Showing the "AI draft" button beside a class-teacher remark (insights Phase I5) - gated on the
   * school's own `aiRemarks` entitlement, separate from `aiLessonNotes`. Only a TEACHER writes the
   * class teacher's remark (a head of level is a TEACHER too); which rows are actually editable is
   * still the sheet's own server-computed `classTeacherEditable`, and the shared monthly AI quota is
   * enforced by the generate call itself.
   */
  draftRemarksWithAi(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "TEACHER";
  },

  /**
   * Using the AI Agent. `entitled` is `aiAgent` from featureStore for a school's staff, or from the
   * creator plan for a tutor. The monthly message allowance is enforced by the backend.
   */
  useAgent(role: Role | undefined, entitled: boolean): boolean {
    return (
      entitled &&
      (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER" || role === "CREATOR")
    );
  },

  /**
   * A guardian's read of their own ward's approved lesson notes - a **separate** check from
   * `viewLessonNotes`, not GUARDIAN added to it, the same reasoning `viewWards` gives for not
   * reusing staff `viewResults`/`viewReports`: the guardian path
   * (`MyWardLessonNotesUseCase`/`GET /api/v1/me/wards/{id}/lesson-notes`) is authorized entirely
   * through the `shared` SPI `GuardianWards` and gated on `APPROVED` status, an entirely separate
   * backend path from `LessonNoteAccessGuard.requireVisible` (which `viewLessonNotes` names, and
   * which `LessonNoteAccessGuardTest` asserts refuses a GUARDIAN caller outright). Gated on the
   * school's Lesson notes entitlement, the same full-lockout shape every other check here uses.
   */
  viewWardLessonNotes(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "GUARDIAN";
  },

  /**
   * Seeing the take-home quiz list / an individual quiz - staff (admins) or a TEACHER assigned
   * (class-teach or subject-teach) to that quiz's class, the backend
   * `TakeHomeQuizAccessGuard.requireVisible` union - the same shape `viewLessonNotes` documents.
   * Gated on the school's Take-home quizzes entitlement, the same full-lockout shape
   * Messages/Timetable/Lesson notes use.
   */
  viewTakeHomeQuizzes(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Authoring/editing/publishing a take-home quiz - admins (any), or a TEACHER who class-teaches
   * or subject-teaches that class (the narrower subject-teach-only-their-own-subject rule is
   * server data the frontend can't evaluate, so this only gates route/nav visibility; the actual
   * save is additionally enforced server-side by `TakeHomeQuizAccessGuard.requireAuthorable`).
   */
  authorTakeHomeQuizzes(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Seeing the learning-resource list / an individual resource - staff (admins) or a TEACHER
   * assigned (class-teach or subject-teach) to that resource's class, the backend
   * `LearningResourceAccessGuard.requireVisible` union - the `viewTakeHomeQuizzes` shape. Gated on
   * the school's On-demand learning entitlement, the same full-lockout shape
   * Messages/Timetable/Lesson notes/Take-home quizzes use.
   */
  viewLearningResources(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Authoring/editing/publishing a learning resource - same role set as `viewLearningResources`
   * (the narrower subject-teach-only-their-own-subject rule is server data the frontend can't
   * evaluate, so this only gates route/nav visibility; the actual save is additionally enforced
   * server-side by `LearningResourceAccessGuard.requireAuthorable`).
   */
  authorLearningResources(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Authoring an `AUDIO`/`VIDEO` learning resource specifically (Phase 35F) - a second,
   * independent flag (`learningMedia`) layered on top of `onDemandLearning`/`authorLearningResources`,
   * so both must hold. The first `can.*` predicate in this file to take two feature flags.
   */
  authorLearningMedia(role: Role | undefined, onDemandLearning: boolean, learningMedia: boolean): boolean {
    return can.authorLearningResources(role, onDemandLearning) && learningMedia;
  },

  /**
   * Authoring an interactive video resource (V161) - the `interactiveVideo` add-on layered on
   * `onDemandLearning`/`authorLearningResources`, the `authorLearningMedia` shape. A school feature
   * only: a CREATOR never holds the flag. Its uploaded-mp4 source also needs `authorLearningMedia`;
   * a YouTube source doesn't. Playing one is never gated by this.
   */
  authorInteractiveVideo(role: Role | undefined, onDemandLearning: boolean, interactiveVideo: boolean): boolean {
    return can.authorLearningResources(role, onDemandLearning) && interactiveVideo;
  },

  /**
   * Posting and replying in a learning resource's class-wide discussion (Phase 35G) - a STUDENT,
   * or a TEACHER; admins moderate but never post (`moderateLearningComments` below). Whether this
   * teacher may read the resource at all, and per-comment `canEdit`, still come from the server -
   * this only gates whether the composer and Reply buttons are reachable.
   */
  postLearningComments(role: Role | undefined, entitled: boolean): boolean {
    return entitled && (role === "STUDENT" || role === "TEACHER");
  },

  /**
   * Hiding/unhiding/deleting a comment, or toggling a resource's `comments_enabled` switch - the
   * same role set as `authorLearningResources`, since moderation is a resource-authoring-adjacent
   * capability, not a separate one.
   */
  moderateLearningComments(role: Role | undefined, entitled: boolean): boolean {
    return can.authorLearningResources(role, entitled);
  },

  /**
   * Seeing a resource's per-student completion roster (Phase 35H) - the same role set as
   * `authorLearningResources`/`moderateLearningComments`, since it's an authoring-adjacent read
   * rather than a separate capability.
   */
  viewLearningCompletions(role: Role | undefined, entitled: boolean): boolean {
    return can.authorLearningResources(role, entitled);
  },

  /**
   * Publishing/unpublishing a quiz's results - same role set as `authorTakeHomeQuizzes`, per the
   * permissions matrix in quiz-module.md (publish/unpublish rows).
   */
  publishTakeHomeQuizResults(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "TEACHER";
  },

  /**
   * Adjusting an attempt's score - TEACHER only, even when entitled. Deliberate: take-home quiz
   * scoring is teacher-write/admin-read with no admin override path, the same rule
   * `assessment`/`attendance` follow - an admin who needs a score changed resets the attempt or
   * asks the teacher (quiz-module.md's permissions matrix, footnote 3).
   */
  adjustTakeHomeQuizScore(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "TEACHER";
  },

  /**
   * A guardian's read of their own ward's take-home quiz results - a **separate** check from
   * `viewTakeHomeQuizzes`, not GUARDIAN added to it, the same reasoning `viewWardLessonNotes`
   * gives: the guardian path is authorized entirely through the `shared` SPI `GuardianWards` and
   * gated on the quiz's own `RESULTS_PUBLISHED` state, an entirely separate backend path from
   * `TakeHomeQuizAccessGuard.requireVisible`. Gated on the school's Take-home quizzes
   * entitlement, the same full-lockout shape every other check here uses.
   */
  viewWardTakeHomeQuizzes(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "GUARDIAN";
  },

  /**
   * A guardian's read-only view of a ward's learning resources - gated on the school's
   * `onDemandLearning` alone (never `studentLogins`: a ward with no login still has their class's
   * resources shown). Its own predicate, the `viewWardTakeHomeQuizzes` convention.
   */
  viewWardLearningResources(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "GUARDIAN";
  },

  /** Setting the platform's own support contact details - SYSTEM_ADMIN only, outside tenant scope entirely. */
  manageSupportContact(role: Role | undefined): boolean {
    return role === "SYSTEM_ADMIN";
  },

  /** Reading the platform's support contact - SCHOOL_ADMIN and BRANCH_ADMIN only, so they have a way to reach KDLMS. */
  viewSupportContact(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Setting the platform's own AI provider/model - SYSTEM_ADMIN only, outside tenant scope
   * entirely, like `manageSupportContact`. Unlike support contact, no school role can even read
   * this - a school never needs to know which provider the operator has chosen, only whether the
   * lesson-notes AI button is entitled (a separate, per-school concern).
   */
  manageAiSettings(role: Role | undefined): boolean {
    return role === "SYSTEM_ADMIN";
  },

  /**
   * Writing, scheduling and sending the platform's newsletters to school admins, creators and
   * hand-entered addresses, and managing the unsubscribe list - SYSTEM_ADMIN only, outside tenant
   * scope entirely, like `manageSupportContact`.
   */
  manageNewsletters(role: Role | undefined): boolean {
    return role === "SYSTEM_ADMIN";
  },

  /**
   * A school's own newsletters to its guardians, teachers, admins and non-teaching staff -
   * SCHOOL_ADMIN on a package with `newsletters`.
   */
  manageSchoolNewsletters(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "SCHOOL_ADMIN";
  },

  /**
   * Seeing the "Fees & Bills" screen at all - SCHOOL_ADMIN or BRANCH_ADMIN (read-only on fee
   * definitions/settings; own-branch pricing/publication land in later phases), gated on the
   * school's Billing package entitlement, the same full-lockout shape Messages/Timetable/Lesson
   * notes/Take-home quizzes use. Deliberately **not** TEACHER - fees are not academic information
   * the class-teach/subject-teach model applies to, per `billing.application.service.
   * BillingAccessGuard`'s own Javadoc (unlike every other gated module, TEACHER has no access at
   * all here). A guardian's own read of their ward's published bills (Phase 21G) gets its own,
   * separate predicate rather than GUARDIAN appended here - the `viewWards`/`viewWardLessonNotes`
   * precedent: that path is authorized entirely through the `shared` SPI `GuardianWards`, an
   * entirely different backend path from `BillingAccessGuard`, which
   * `BillingAccessGuardTest` asserts refuses a GUARDIAN caller outright.
   */
  viewBilling(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Creating/editing/deleting a fee definition - SCHOOL_ADMIN only; BRANCH_ADMIN reads the
   * catalogue via `viewBilling` but gets a real 403 on a write here (not this module's usual
   * 404-not-403 shape - see `FeeController`'s Javadoc: fee definitions are school-wide, not
   * something a BRANCH_ADMIN partially owns, unlike branch-scoped pricing/publication).
   */
  manageFees(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Saving a branch's fee price grid, or copying prices from another session - SCHOOL_ADMIN (any
   * branch) or BRANCH_ADMIN (own branch, enforced server-side by `BillingAccessGuard.
   * requireBranchWritable` - 404, not 403, this module's usual shape, unlike `manageFees`/
   * `manageBillingSettings` which stay SCHOOL_ADMIN-only).
   */
  manageFeePrices(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * The school-bus fee's routes, fares, and rider assignment (Phase 22) - `manageFeePrices`'s
   * body exactly, since all three are the same branch-scoped write `BillingAccessGuard.
   * requireBranchWritable` grants: SCHOOL_ADMIN (any branch) or BRANCH_ADMIN (own branch).
   */
  manageTransport(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Saving a branch+session's advance-bill plan (which class bills at which level before
   * promotion), or copying it from another session (Phase 24) - `manageFeePrices`'s body
   * exactly, since it's the same branch-scoped write `BillingAccessGuard.requireBranchWritable`
   * grants: SCHOOL_ADMIN (any branch) or BRANCH_ADMIN (own branch).
   */
  manageAdvanceBills(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /** Editing billing settings (currency, bank accounts, instructions) - SCHOOL_ADMIN only, mirrors `manageFees`. */
  manageBillingSettings(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Publishing/unpublishing a branch's term bills, or issuing missing deliveries to newly-joined
   * students - SCHOOL_ADMIN (any branch) or BRANCH_ADMIN (own branch, enforced server-side by
   * `BillingAccessGuard.requireBranchWritable`), the `manageFeePrices` shape exactly.
   */
  publishBills(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Editing one student's optional-fee opt-ins, per-fee overrides, and custom charges (Phase 25) -
   * `manageFeePrices`'s body exactly, the same branch-scoped write `BillingAccessGuard.
   * requireBranchWritable` grants against the student's own resolved class/branch: SCHOOL_ADMIN
   * (any branch) or BRANCH_ADMIN (own branch). Deliberately not TEACHER, matching every other
   * write in this module.
   */
  editStudentBills(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Generating a stateless prospective bill for a child who isn't a `students` row yet (Phase 42)
   * - `editStudentBills`'s body exactly, the same branch-scoped write `BillingAccessGuard.
   * requireBranchWritable` grants: SCHOOL_ADMIN (any branch) or BRANCH_ADMIN (own branch).
   * Deliberately not TEACHER, matching every other write in this module.
   */
  generateProspectiveBills(role: Role | undefined, entitled: boolean): boolean {
    if (!entitled) {
      return false;
    }
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * A guardian's Fees page (Phase 45G, replacing the Phase 21G Bills page) - their own ward's
   * bills, payments, balances and receipts. A **separate** check from `viewBilling`, not GUARDIAN
   * added to it: the guardian path (`MyWardFeesUseCase`/`GET /api/v1/me/wards/{id}/fees`, and the
   * older `MyWardBillsUseCase` bill read the page's "View bill" still uses) is authorized entirely
   * through the `shared` SPI `GuardianWards`, an entirely separate backend path from
   * `BillingAccessGuard` (which `viewBilling` names, and which `BillingAccessGuardTest` asserts
   * refuses a GUARDIAN caller outright). Gated on the school's Billing entitlement, the same
   * full-lockout shape every other check here uses.
   */
  viewWardFees(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "GUARDIAN";
  },

  /**
   * A guardian logging, editing or withdrawing a fee payment for their ward (Phase 45G/45H) -
   * `viewWardFees`'s body today, kept as its own check so the write side can narrow later without
   * touching nav. Per-term "already paid in full" is the backend's `canLogPayment`, not this.
   */
  logWardPayment(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "GUARDIAN";
  },

  /**
   * Reviewing, recording, voiding and correcting fee payments, and reading the payments queue,
   * collection summary and CSV export (Phase 45I) - SCHOOL_ADMIN (any branch) or BRANCH_ADMIN
   * (its own branch's allocations only, enforced server-side per allocation). Mirrors
   * `FeePaymentController`'s class-level `@PreAuthorize`; no TEACHER/INVENTORY_MANAGER (D15).
   */
  manageFeePayments(role: Role | undefined, entitled: boolean): boolean {
    return entitled && (role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN");
  },

  /**
   * The inventory module's own entry gate - SCHOOL_ADMIN, BRANCH_ADMIN, or INVENTORY_MANAGER, no
   * TEACHER access anywhere in this module (the `billing` shape). Deliberately **no `entitled`
   * parameter**, unlike `viewBilling` - inventory is ungated, every school gets it regardless of
   * package.
   */
  viewInventory(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "INVENTORY_MANAGER";
  },

  /** Item-type/item catalogue writes - SCHOOL_ADMIN only, a real 403 for BRANCH_ADMIN/INVENTORY_MANAGER (the `manageFees` shape): the catalogue is school-wide, not something either partially owns. */
  manageInventoryCatalogue(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN";
  },

  /**
   * Receiving/adjusting a branch's stock - SCHOOL_ADMIN (any branch) or BRANCH_ADMIN (own branch,
   * enforced server-side by `InventoryAccessGuard.requireBranchWritable`). Deliberately excludes
   * INVENTORY_MANAGER, who may raise a requisition (`manageRequisitions`) and issue stock directly
   * (`issueStock`) but not receive or adjust it.
   */
  manageInventoryStock(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Issuing stock directly to a named recipient (Phase 40) - SCHOOL_ADMIN (any branch),
   * BRANCH_ADMIN, or INVENTORY_MANAGER (own branch, enforced server-side by
   * `InventoryAccessGuard.requireBranchAccess`) - the natural storekeeper, unlike
   * `manageInventoryStock`'s receive/adjust.
   */
  issueStock(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "INVENTORY_MANAGER";
  },

  /**
   * Raising/editing/submitting/withdrawing/cancelling a requisition - SCHOOL_ADMIN/BRANCH_ADMIN
   * (own branch) or INVENTORY_MANAGER (own branch, own requisitions only, enforced server-side by
   * `InventoryAccessGuard.requireBranchAccess`). Unlike `manageInventoryStock`, this admits
   * INVENTORY_MANAGER - one of this module's raise-only capabilities.
   */
  manageRequisitions(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN" || role === "INVENTORY_MANAGER";
  },

  /**
   * Approving/rejecting/fulfilling a requisition - SCHOOL_ADMIN/BRANCH_ADMIN only, enforced
   * server-side by `InventoryAccessGuard.requireBranchWritable`. Deliberately excludes
   * INVENTORY_MANAGER even for a requisition they raised themselves - the review/write gate stays
   * admin-only.
   */
  reviewRequisitions(role: Role | undefined): boolean {
    return role === "SCHOOL_ADMIN" || role === "BRANCH_ADMIN";
  },

  /**
   * Whether the calling STUDENT may reach the student portal at all - the `viewWards` shape for
   * the fourth portal (Phase 35C). Ungated on any subscription flag here, matching
   * `StudentLayout`'s route guard: `SubscriptionFeature.STUDENT_LOGINS` is enforced server-side,
   * inside `shared.application.port.out.StudentIdentity#resolve` (see CLAUDE.md's Domain Rules),
   * not client-side by this predicate - a downgraded school's student still lands on `/student`
   * and sees a 403 from the API, not a route bounce.
   */
  viewStudentPortal(role: Role | undefined): boolean {
    return role === "STUDENT";
  },

  /**
   * The student portal's own Timetable tab - gated on the school's Timetables package
   * entitlement, the `viewWardFees`/`viewTimetable` shape.
   */
  viewStudentTimetable(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "STUDENT";
  },

  /**
   * The student portal's own Resources tab (Phase 35E) - gated on the school's On-demand learning
   * entitlement, the `viewStudentTimetable` shape.
   */
  viewStudentResources(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "STUDENT";
  },

  /**
   * The student portal's own Quizzes tab (Phase 35I.3) - gated on the school's Take-home quizzes
   * entitlement, the `viewStudentTimetable`/`viewStudentResources` shape. A separate predicate
   * from `viewTakeHomeQuizzes` (staff) and `viewWardTakeHomeQuizzes` (guardian) - the
   * `viewWardTakeHomeQuizzes` convention: the backend path is entirely different per role, so each
   * gets its own predicate rather than widening one to admit every role.
   */
  viewStudentQuizzes(role: Role | undefined, entitled: boolean): boolean {
    return entitled && role === "STUDENT";
  },
};
