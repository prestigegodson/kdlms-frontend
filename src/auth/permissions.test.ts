import { describe, expect, it } from "vitest";
import type { Role } from "@/api/types";
import { can, isLevelHead, type TeacherScope } from "@/auth/permissions";

describe("Head of Level", () => {
  const head: TeacherScope = { isClassTeacher: false, headOfLevelIds: ["level-primary"] };
  const plainTeacher: TeacherScope = { isClassTeacher: true, headOfLevelIds: [] };

  it("is a TEACHER with at least one headed level - never another role, never an empty list", () => {
    expect(isLevelHead("TEACHER", head)).toBe(true);
    expect(isLevelHead("TEACHER", plainTeacher)).toBe(false);
    expect(isLevelHead("TEACHER", { isClassTeacher: true })).toBe(false);
    expect(isLevelHead("TEACHER", null)).toBe(false);
    expect(isLevelHead("BRANCH_ADMIN", head)).toBe(false);
    expect(isLevelHead("INVENTORY_MANAGER", head)).toBe(false);
  });

  it("gets BRANCH_ADMIN-equivalent academic controls", () => {
    expect(can.manageAcademics("TEACHER", head)).toBe(true);
    expect(can.viewSubjectCatalogue("TEACHER", head)).toBe(true);
    expect(can.viewStudentProfile("TEACHER", head)).toBe(true);
    expect(can.publishResults("TEACHER", head)).toBe(true);
    expect(can.recordPrincipalRemark("TEACHER", head)).toBe(true);
    expect(can.viewTeachers("TEACHER", head)).toBe(true);
    expect(can.viewAttendance("TEACHER", head)).toBe(true);
    expect(can.manageTimetable("TEACHER", true, head)).toBe(true);
    expect(can.reviewLessonNotes("TEACHER", true, head)).toBe(true);
    expect(can.viewMessages("TEACHER", head, true)).toBe(true);
  });

  it("does not get the admin-only writes the agreed defaults keep back", () => {
    expect(can.manageTeachers("TEACHER")).toBe(false);
    expect(can.manageLevelHeads("TEACHER")).toBe(false);
    expect(can.manageSessions("TEACHER")).toBe(false);
    expect(can.manageStudentMedical("TEACHER")).toBe(false);
    // Student records are read-only for a head - no register/edit/promote, and no subject or
    // login management beyond what their own class-teacher assignment gives them.
    expect(can.manageStudents("TEACHER")).toBe(false);
    expect(can.managePromotions("TEACHER")).toBe(false);
    expect(can.manageStudentSubjects("TEACHER", head)).toBe(false);
    expect(can.manageStudentLogins("TEACHER", head, true)).toBe(false);
    expect(can.manageStudentLogins("TEACHER", { ...head, isClassTeacher: true }, true)).toBe(true);
    expect(can.deleteStudents("TEACHER")).toBe(false);
    expect(can.manageGuardians("TEACHER")).toBe(false);
    expect(can.deleteSubjects("TEACHER")).toBe(false);
    expect(can.manageLevels("TEACHER")).toBe(false);
    expect(can.viewBilling("TEACHER", true)).toBe(false);
    expect(can.viewInventory("TEACHER")).toBe(false);
    // Recording and marking stay tied to their own teaching assignments, never to the headship.
    expect(can.markAttendance("TEACHER", head)).toBe(false);
    expect(can.composeMessages("TEACHER", head, true)).toBe(false);
  });

  it("leaves an ordinary teacher's academic admin controls closed", () => {
    expect(can.manageAcademics("TEACHER", plainTeacher)).toBe(false);
    expect(can.viewStudentProfile("TEACHER", plainTeacher)).toBe(false);
    expect(can.publishResults("TEACHER", plainTeacher)).toBe(false);
    expect(can.viewTeachers("TEACHER", plainTeacher)).toBe(false);
    expect(can.reviewLessonNotes("TEACHER", true, plainTeacher)).toBe(false);
  });

  it("makes only a SCHOOL_ADMIN able to assign headships", () => {
    expect(can.manageLevelHeads("SCHOOL_ADMIN")).toBe(true);
    expect(can.manageLevelHeads("BRANCH_ADMIN")).toBe(false);
  });
});

describe("can.viewMessages", () => {
  it("is false for every role when the school isn't entitled, regardless of role or scope", () => {
    expect(can.viewMessages("SCHOOL_ADMIN", null, false)).toBe(false);
    expect(can.viewMessages("BRANCH_ADMIN", null, false)).toBe(false);
    expect(can.viewMessages("TEACHER", { isClassTeacher: true }, false)).toBe(false);
    expect(can.viewMessages("GUARDIAN", null, false)).toBe(false);
  });

  it("is true for SCHOOL_ADMIN/BRANCH_ADMIN/GUARDIAN once entitled, with no scope requirement", () => {
    expect(can.viewMessages("SCHOOL_ADMIN", null, true)).toBe(true);
    expect(can.viewMessages("BRANCH_ADMIN", null, true)).toBe(true);
    expect(can.viewMessages("GUARDIAN", null, true)).toBe(true);
  });

  it("is true for a TEACHER only when they class-teach at least one class", () => {
    expect(can.viewMessages("TEACHER", { isClassTeacher: true }, true)).toBe(true);
    expect(can.viewMessages("TEACHER", { isClassTeacher: false }, true)).toBe(false);
    expect(can.viewMessages("TEACHER", null, true)).toBe(false);
  });
});

describe("can.manageBranchAdmins", () => {
  it("is true only for SCHOOL_ADMIN", () => {
    expect(can.manageBranchAdmins("SCHOOL_ADMIN")).toBe(true);
    expect(can.manageBranchAdmins("BRANCH_ADMIN")).toBe(false);
    expect(can.manageBranchAdmins("TEACHER")).toBe(false);
    expect(can.manageBranchAdmins("GUARDIAN")).toBe(false);
    expect(can.manageBranchAdmins(undefined)).toBe(false);
  });
});

describe("can.composeMessages", () => {
  it("is true only for an entitled class-teaching TEACHER", () => {
    expect(can.composeMessages("TEACHER", { isClassTeacher: true }, true)).toBe(true);
  });

  it("is false for admins even when entitled - only the class teacher starts a thread", () => {
    expect(can.composeMessages("SCHOOL_ADMIN", null, true)).toBe(false);
    expect(can.composeMessages("BRANCH_ADMIN", null, true)).toBe(false);
  });

  it("is false for a GUARDIAN - a guardian may only reply, never start a thread", () => {
    expect(can.composeMessages("GUARDIAN", null, true)).toBe(false);
  });

  it("is false when the school isn't entitled, even for a class-teaching TEACHER", () => {
    expect(can.composeMessages("TEACHER", { isClassTeacher: true }, false)).toBe(false);
  });

  it("is false for a subject-teacher-only account", () => {
    expect(can.composeMessages("TEACHER", { isClassTeacher: false }, true)).toBe(false);
  });
});

describe("can.managePeriodGrid", () => {
  it("is true only for an entitled SCHOOL_ADMIN", () => {
    expect(can.managePeriodGrid("SCHOOL_ADMIN", true)).toBe(true);
  });

  it("is false when the school isn't entitled, even for SCHOOL_ADMIN", () => {
    expect(can.managePeriodGrid("SCHOOL_ADMIN", false)).toBe(false);
  });

  it("is false for every other role, even when entitled", () => {
    expect(can.managePeriodGrid("BRANCH_ADMIN", true)).toBe(false);
    expect(can.managePeriodGrid("TEACHER", true)).toBe(false);
    expect(can.managePeriodGrid("GUARDIAN", true)).toBe(false);
    expect(can.managePeriodGrid(undefined, true)).toBe(false);
  });
});

describe("can.viewPeriodGrid", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.viewPeriodGrid("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.viewPeriodGrid("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false when the school isn't entitled, even for SCHOOL_ADMIN/BRANCH_ADMIN", () => {
    expect(can.viewPeriodGrid("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.viewPeriodGrid("BRANCH_ADMIN", false)).toBe(false);
  });

  it("is false for every other role, even when entitled", () => {
    expect(can.viewPeriodGrid("TEACHER", true)).toBe(false);
    expect(can.viewPeriodGrid("GUARDIAN", true)).toBe(false);
    expect(can.viewPeriodGrid(undefined, true)).toBe(false);
  });
});

describe("can.viewLessonNotes", () => {
  it("is true for an entitled SCHOOL_ADMIN, BRANCH_ADMIN, or TEACHER", () => {
    expect(can.viewLessonNotes("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.viewLessonNotes("BRANCH_ADMIN", true)).toBe(true);
    expect(can.viewLessonNotes("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled, even for staff roles", () => {
    expect(can.viewLessonNotes("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.viewLessonNotes("TEACHER", false)).toBe(false);
  });

  it("is false for GUARDIAN, even when entitled", () => {
    expect(can.viewLessonNotes("GUARDIAN", true)).toBe(false);
    expect(can.viewLessonNotes(undefined, true)).toBe(false);
  });
});

describe("can.authorLessonNotes", () => {
  it("is true for an entitled SCHOOL_ADMIN, BRANCH_ADMIN, or TEACHER", () => {
    expect(can.authorLessonNotes("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.authorLessonNotes("BRANCH_ADMIN", true)).toBe(true);
    expect(can.authorLessonNotes("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.authorLessonNotes("TEACHER", false)).toBe(false);
  });

  it("is false for GUARDIAN, even when entitled", () => {
    expect(can.authorLessonNotes("GUARDIAN", true)).toBe(false);
  });
});

describe("can.reviewLessonNotes", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.reviewLessonNotes("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.reviewLessonNotes("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false for TEACHER, even when entitled - narrower than authorLessonNotes", () => {
    expect(can.reviewLessonNotes("TEACHER", true)).toBe(false);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.reviewLessonNotes("SCHOOL_ADMIN", false)).toBe(false);
  });

  it("is false for GUARDIAN, even when entitled", () => {
    expect(can.reviewLessonNotes("GUARDIAN", true)).toBe(false);
  });
});

describe("can.viewWardLessonNotes", () => {
  it("is true only for an entitled GUARDIAN", () => {
    expect(can.viewWardLessonNotes("GUARDIAN", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.viewWardLessonNotes("GUARDIAN", false)).toBe(false);
  });

  it("is false for every staff role, even when entitled - a separate backend path from viewLessonNotes", () => {
    expect(can.viewWardLessonNotes("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.viewWardLessonNotes("BRANCH_ADMIN", true)).toBe(false);
    expect(can.viewWardLessonNotes("TEACHER", true)).toBe(false);
    expect(can.viewWardLessonNotes(undefined, true)).toBe(false);
  });
});

describe("can.viewTakeHomeQuizzes", () => {
  it("is true for an entitled SCHOOL_ADMIN, BRANCH_ADMIN, or TEACHER", () => {
    expect(can.viewTakeHomeQuizzes("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.viewTakeHomeQuizzes("BRANCH_ADMIN", true)).toBe(true);
    expect(can.viewTakeHomeQuizzes("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled, even for staff roles", () => {
    expect(can.viewTakeHomeQuizzes("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.viewTakeHomeQuizzes("TEACHER", false)).toBe(false);
  });

  it("is false for GUARDIAN, even when entitled", () => {
    expect(can.viewTakeHomeQuizzes("GUARDIAN", true)).toBe(false);
    expect(can.viewTakeHomeQuizzes(undefined, true)).toBe(false);
  });
});

describe("can.authorTakeHomeQuizzes", () => {
  it("is true for an entitled SCHOOL_ADMIN, BRANCH_ADMIN, or TEACHER", () => {
    expect(can.authorTakeHomeQuizzes("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.authorTakeHomeQuizzes("BRANCH_ADMIN", true)).toBe(true);
    expect(can.authorTakeHomeQuizzes("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.authorTakeHomeQuizzes("TEACHER", false)).toBe(false);
  });

  it("is false for GUARDIAN, even when entitled", () => {
    expect(can.authorTakeHomeQuizzes("GUARDIAN", true)).toBe(false);
  });
});

describe("can.publishTakeHomeQuizResults", () => {
  it("is true for an entitled SCHOOL_ADMIN, BRANCH_ADMIN, or TEACHER", () => {
    expect(can.publishTakeHomeQuizResults("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.publishTakeHomeQuizResults("BRANCH_ADMIN", true)).toBe(true);
    expect(can.publishTakeHomeQuizResults("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.publishTakeHomeQuizResults("SCHOOL_ADMIN", false)).toBe(false);
  });

  it("is false for GUARDIAN, even when entitled", () => {
    expect(can.publishTakeHomeQuizResults("GUARDIAN", true)).toBe(false);
  });
});

describe("can.adjustTakeHomeQuizScore", () => {
  it("is true only for an entitled TEACHER", () => {
    expect(can.adjustTakeHomeQuizScore("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled, even for TEACHER", () => {
    expect(can.adjustTakeHomeQuizScore("TEACHER", false)).toBe(false);
  });

  it("is false for SCHOOL_ADMIN/BRANCH_ADMIN even when entitled - no admin override path", () => {
    expect(can.adjustTakeHomeQuizScore("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.adjustTakeHomeQuizScore("BRANCH_ADMIN", true)).toBe(false);
  });

  it("is false for GUARDIAN and undefined", () => {
    expect(can.adjustTakeHomeQuizScore("GUARDIAN", true)).toBe(false);
    expect(can.adjustTakeHomeQuizScore(undefined, true)).toBe(false);
  });
});

describe("can.viewWardTakeHomeQuizzes", () => {
  it("is true only for an entitled GUARDIAN", () => {
    expect(can.viewWardTakeHomeQuizzes("GUARDIAN", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.viewWardTakeHomeQuizzes("GUARDIAN", false)).toBe(false);
  });

  it("is false for every staff role, even when entitled - a separate backend path from viewTakeHomeQuizzes", () => {
    expect(can.viewWardTakeHomeQuizzes("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.viewWardTakeHomeQuizzes("BRANCH_ADMIN", true)).toBe(false);
    expect(can.viewWardTakeHomeQuizzes("TEACHER", true)).toBe(false);
    expect(can.viewWardTakeHomeQuizzes(undefined, true)).toBe(false);
  });
});

describe("can.manageSupportContact", () => {
  it("is true only for SYSTEM_ADMIN", () => {
    expect(can.manageSupportContact("SYSTEM_ADMIN")).toBe(true);
    expect(can.manageSupportContact("SCHOOL_ADMIN")).toBe(false);
    expect(can.manageSupportContact("BRANCH_ADMIN")).toBe(false);
    expect(can.manageSupportContact("TEACHER")).toBe(false);
    expect(can.manageSupportContact("GUARDIAN")).toBe(false);
    expect(can.manageSupportContact(undefined)).toBe(false);
  });
});

describe("can.manageNewsletters", () => {
  it("is true only for SYSTEM_ADMIN", () => {
    expect(can.manageNewsletters("SYSTEM_ADMIN")).toBe(true);
    expect(can.manageNewsletters("SCHOOL_ADMIN")).toBe(false);
    expect(can.manageNewsletters("CREATOR")).toBe(false);
    expect(can.manageNewsletters(undefined)).toBe(false);
  });
});

describe("can.manageSchoolNewsletters", () => {
  it("is true only for a SCHOOL_ADMIN whose school has the feature", () => {
    expect(can.manageSchoolNewsletters("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.manageSchoolNewsletters("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.manageSchoolNewsletters("BRANCH_ADMIN", true)).toBe(false);
    expect(can.manageSchoolNewsletters("TEACHER", true)).toBe(false);
    expect(can.manageSchoolNewsletters("SYSTEM_ADMIN", true)).toBe(false);
    expect(can.manageSchoolNewsletters(undefined, true)).toBe(false);
  });
});

describe("can.recordRemarks", () => {
  it("is true for a class-teaching TEACHER", () => {
    expect(can.recordRemarks("TEACHER", { isClassTeacher: true })).toBe(true);
  });

  it("is false for a subject-teacher-only account", () => {
    expect(can.recordRemarks("TEACHER", { isClassTeacher: false })).toBe(false);
    expect(can.recordRemarks("TEACHER", null)).toBe(false);
  });

  it("is true for a Head of Level who class-teaches nothing", () => {
    expect(can.recordRemarks("TEACHER", { isClassTeacher: false, headOfLevelIds: ["level-1"] })).toBe(true);
  });

  it("is false for every admin role, even class-teacher scope aside", () => {
    expect(can.recordRemarks("SCHOOL_ADMIN", { isClassTeacher: true })).toBe(false);
    expect(can.recordRemarks("BRANCH_ADMIN", { isClassTeacher: true })).toBe(false);
    expect(can.recordRemarks("GUARDIAN", { isClassTeacher: true })).toBe(false);
  });
});

describe("can.recordPrincipalRemark", () => {
  it("is true only for SCHOOL_ADMIN/BRANCH_ADMIN", () => {
    expect(can.recordPrincipalRemark("SCHOOL_ADMIN")).toBe(true);
    expect(can.recordPrincipalRemark("BRANCH_ADMIN")).toBe(true);
  });

  it("is false for a TEACHER - not even a class teacher writes the principal's half", () => {
    expect(can.recordPrincipalRemark("TEACHER")).toBe(false);
  });

  it("is false for GUARDIAN and undefined", () => {
    expect(can.recordPrincipalRemark("GUARDIAN")).toBe(false);
    expect(can.recordPrincipalRemark(undefined)).toBe(false);
  });
});

describe("can.viewSupportContact", () => {
  it("is true only for SCHOOL_ADMIN/BRANCH_ADMIN", () => {
    expect(can.viewSupportContact("SCHOOL_ADMIN")).toBe(true);
    expect(can.viewSupportContact("BRANCH_ADMIN")).toBe(true);
    expect(can.viewSupportContact("SYSTEM_ADMIN")).toBe(false);
    expect(can.viewSupportContact("TEACHER")).toBe(false);
    expect(can.viewSupportContact("GUARDIAN")).toBe(false);
    expect(can.viewSupportContact(undefined)).toBe(false);
  });
});

describe("can.manageAiSettings", () => {
  it("is true only for SYSTEM_ADMIN", () => {
    expect(can.manageAiSettings("SYSTEM_ADMIN")).toBe(true);
    expect(can.manageAiSettings("SCHOOL_ADMIN")).toBe(false);
    expect(can.manageAiSettings("BRANCH_ADMIN")).toBe(false);
    expect(can.manageAiSettings("TEACHER")).toBe(false);
    expect(can.manageAiSettings("GUARDIAN")).toBe(false);
    expect(can.manageAiSettings(undefined)).toBe(false);
  });
});

describe("can.viewBilling", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.viewBilling("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.viewBilling("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false for TEACHER, even when entitled - fees are not academic information", () => {
    expect(can.viewBilling("TEACHER", true)).toBe(false);
  });

  it("is false when the school isn't entitled, even for staff roles", () => {
    expect(can.viewBilling("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.viewBilling("BRANCH_ADMIN", false)).toBe(false);
  });

  it("is false for GUARDIAN, even when entitled", () => {
    expect(can.viewBilling("GUARDIAN", true)).toBe(false);
    expect(can.viewBilling(undefined, true)).toBe(false);
  });
});

describe("can.manageFees", () => {
  it("is true only for an entitled SCHOOL_ADMIN", () => {
    expect(can.manageFees("SCHOOL_ADMIN", true)).toBe(true);
  });

  it("is false for BRANCH_ADMIN - read-only on fee definitions", () => {
    expect(can.manageFees("BRANCH_ADMIN", true)).toBe(false);
  });

  it("is false for TEACHER and GUARDIAN, even when entitled", () => {
    expect(can.manageFees("TEACHER", true)).toBe(false);
    expect(can.manageFees("GUARDIAN", true)).toBe(false);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.manageFees("SCHOOL_ADMIN", false)).toBe(false);
  });
});

describe("can.manageFeePrices", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.manageFeePrices("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.manageFeePrices("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false for TEACHER and GUARDIAN, even when entitled", () => {
    expect(can.manageFeePrices("TEACHER", true)).toBe(false);
    expect(can.manageFeePrices("GUARDIAN", true)).toBe(false);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.manageFeePrices("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.manageFeePrices("BRANCH_ADMIN", false)).toBe(false);
  });
});

describe("can.editStudentBills", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.editStudentBills("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.editStudentBills("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false for TEACHER and GUARDIAN, even when entitled", () => {
    expect(can.editStudentBills("TEACHER", true)).toBe(false);
    expect(can.editStudentBills("GUARDIAN", true)).toBe(false);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.editStudentBills("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.editStudentBills("BRANCH_ADMIN", false)).toBe(false);
  });
});

describe("can.manageAdvanceBills", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.manageAdvanceBills("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.manageAdvanceBills("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false for TEACHER and GUARDIAN, even when entitled", () => {
    expect(can.manageAdvanceBills("TEACHER", true)).toBe(false);
    expect(can.manageAdvanceBills("GUARDIAN", true)).toBe(false);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.manageAdvanceBills("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.manageAdvanceBills("BRANCH_ADMIN", false)).toBe(false);
  });
});

describe("can.manageBillingSettings", () => {
  it("is true only for an entitled SCHOOL_ADMIN", () => {
    expect(can.manageBillingSettings("SCHOOL_ADMIN", true)).toBe(true);
  });

  it("is false for BRANCH_ADMIN, TEACHER, and GUARDIAN, even when entitled", () => {
    expect(can.manageBillingSettings("BRANCH_ADMIN", true)).toBe(false);
    expect(can.manageBillingSettings("TEACHER", true)).toBe(false);
    expect(can.manageBillingSettings("GUARDIAN", true)).toBe(false);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.manageBillingSettings("SCHOOL_ADMIN", false)).toBe(false);
  });
});

describe("can.publishBills", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.publishBills("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.publishBills("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false for TEACHER and GUARDIAN, even when entitled", () => {
    expect(can.publishBills("TEACHER", true)).toBe(false);
    expect(can.publishBills("GUARDIAN", true)).toBe(false);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.publishBills("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.publishBills("BRANCH_ADMIN", false)).toBe(false);
  });
});

describe("can.viewWardFees", () => {
  it("is true only for an entitled GUARDIAN", () => {
    expect(can.viewWardFees("GUARDIAN", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.viewWardFees("GUARDIAN", false)).toBe(false);
  });

  it("is false for every staff role, even when entitled - a separate backend path from viewBilling", () => {
    expect(can.viewWardFees("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.viewWardFees("BRANCH_ADMIN", true)).toBe(false);
    expect(can.viewWardFees("TEACHER", true)).toBe(false);
    expect(can.viewWardFees(undefined, true)).toBe(false);
  });
});

describe("can.viewStudentPortal", () => {
  it("is true only for STUDENT", () => {
    expect(can.viewStudentPortal("STUDENT")).toBe(true);
  });

  it("is false for every other role", () => {
    expect(can.viewStudentPortal("GUARDIAN")).toBe(false);
    expect(can.viewStudentPortal("SCHOOL_ADMIN")).toBe(false);
    expect(can.viewStudentPortal("BRANCH_ADMIN")).toBe(false);
    expect(can.viewStudentPortal("TEACHER")).toBe(false);
    expect(can.viewStudentPortal("INVENTORY_MANAGER")).toBe(false);
    expect(can.viewStudentPortal(undefined)).toBe(false);
  });
});

describe("can.viewStudentTimetable", () => {
  it("is true only for an entitled STUDENT", () => {
    expect(can.viewStudentTimetable("STUDENT", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.viewStudentTimetable("STUDENT", false)).toBe(false);
  });

  it("is false for every staff/guardian role, even when entitled", () => {
    expect(can.viewStudentTimetable("GUARDIAN", true)).toBe(false);
    expect(can.viewStudentTimetable("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.viewStudentTimetable("TEACHER", true)).toBe(false);
    expect(can.viewStudentTimetable(undefined, true)).toBe(false);
  });
});

describe("can.logWardPayment", () => {
  it("is true only for an entitled GUARDIAN", () => {
    expect(can.logWardPayment("GUARDIAN", true)).toBe(true);
    expect(can.logWardPayment("GUARDIAN", false)).toBe(false);
    expect(can.logWardPayment("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.logWardPayment("BRANCH_ADMIN", true)).toBe(false);
  });
});

describe("can.viewInventory", () => {
  it("is true for SCHOOL_ADMIN, BRANCH_ADMIN, and INVENTORY_MANAGER alike - the module's own entry gate", () => {
    expect(can.viewInventory("SCHOOL_ADMIN")).toBe(true);
    expect(can.viewInventory("BRANCH_ADMIN")).toBe(true);
    expect(can.viewInventory("INVENTORY_MANAGER")).toBe(true);
  });

  it("is false for TEACHER and GUARDIAN - no entitlement check either way, this module is ungated", () => {
    expect(can.viewInventory("TEACHER")).toBe(false);
    expect(can.viewInventory("GUARDIAN")).toBe(false);
    expect(can.viewInventory(undefined)).toBe(false);
  });
});

describe("can.manageInventoryCatalogue", () => {
  it("is true only for SCHOOL_ADMIN - a real 403 for BRANCH_ADMIN/INVENTORY_MANAGER, not a 404", () => {
    expect(can.manageInventoryCatalogue("SCHOOL_ADMIN")).toBe(true);
    expect(can.manageInventoryCatalogue("BRANCH_ADMIN")).toBe(false);
    expect(can.manageInventoryCatalogue("INVENTORY_MANAGER")).toBe(false);
  });
});

describe("can.manageInventoryStock", () => {
  it("is true for SCHOOL_ADMIN/BRANCH_ADMIN but false for INVENTORY_MANAGER - raising a requisition isn't moving stock", () => {
    expect(can.manageInventoryStock("SCHOOL_ADMIN")).toBe(true);
    expect(can.manageInventoryStock("BRANCH_ADMIN")).toBe(true);
    expect(can.manageInventoryStock("INVENTORY_MANAGER")).toBe(false);
  });
});

describe("can.manageRequisitions vs can.reviewRequisitions", () => {
  it("INVENTORY_MANAGER may raise a requisition but never review one - the seam this role exists to express", () => {
    expect(can.manageRequisitions("INVENTORY_MANAGER")).toBe(true);
    expect(can.reviewRequisitions("INVENTORY_MANAGER")).toBe(false);
  });

  it("SCHOOL_ADMIN and BRANCH_ADMIN may both raise and review, own-branch scoped server-side", () => {
    expect(can.manageRequisitions("SCHOOL_ADMIN")).toBe(true);
    expect(can.reviewRequisitions("SCHOOL_ADMIN")).toBe(true);
    expect(can.manageRequisitions("BRANCH_ADMIN")).toBe(true);
    expect(can.reviewRequisitions("BRANCH_ADMIN")).toBe(true);
  });

  it("is false for TEACHER and GUARDIAN on both", () => {
    expect(can.manageRequisitions("TEACHER")).toBe(false);
    expect(can.reviewRequisitions("TEACHER")).toBe(false);
    expect(can.manageRequisitions("GUARDIAN")).toBe(false);
    expect(can.reviewRequisitions("GUARDIAN")).toBe(false);
  });
});

describe("can.manageStudentLogins", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN regardless of scope", () => {
    expect(can.manageStudentLogins("SCHOOL_ADMIN", null, true)).toBe(true);
    expect(can.manageStudentLogins("BRANCH_ADMIN", null, true)).toBe(true);
  });

  it("is true for an entitled class-teaching TEACHER, false for a subject-teacher-only one", () => {
    expect(can.manageStudentLogins("TEACHER", { isClassTeacher: true }, true)).toBe(true);
    expect(can.manageStudentLogins("TEACHER", { isClassTeacher: false }, true)).toBe(false);
    expect(can.manageStudentLogins("TEACHER", null, true)).toBe(false);
  });

  it("is false when the school isn't entitled, even for SCHOOL_ADMIN", () => {
    expect(can.manageStudentLogins("SCHOOL_ADMIN", null, false)).toBe(false);
    expect(can.manageStudentLogins("TEACHER", { isClassTeacher: true }, false)).toBe(false);
  });

  it("is false for GUARDIAN and INVENTORY_MANAGER, even when entitled", () => {
    expect(can.manageStudentLogins("GUARDIAN", null, true)).toBe(false);
    expect(can.manageStudentLogins("INVENTORY_MANAGER", null, true)).toBe(false);
    expect(can.manageStudentLogins(undefined, null, true)).toBe(false);
  });
});

describe("can.viewLearningResources", () => {
  it("is true for an entitled SCHOOL_ADMIN, BRANCH_ADMIN, or TEACHER", () => {
    expect(can.viewLearningResources("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.viewLearningResources("BRANCH_ADMIN", true)).toBe(true);
    expect(can.viewLearningResources("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled, even for staff roles", () => {
    expect(can.viewLearningResources("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.viewLearningResources("TEACHER", false)).toBe(false);
  });

  it("is false for GUARDIAN or STUDENT, even when entitled", () => {
    expect(can.viewLearningResources("GUARDIAN", true)).toBe(false);
    expect(can.viewLearningResources("STUDENT", true)).toBe(false);
    expect(can.viewLearningResources(undefined, true)).toBe(false);
  });
});

describe("can.authorLearningResources", () => {
  it("is true for an entitled SCHOOL_ADMIN, BRANCH_ADMIN, or TEACHER", () => {
    expect(can.authorLearningResources("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.authorLearningResources("BRANCH_ADMIN", true)).toBe(true);
    expect(can.authorLearningResources("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.authorLearningResources("TEACHER", false)).toBe(false);
  });

  it("is false for GUARDIAN or STUDENT, even when entitled", () => {
    expect(can.authorLearningResources("GUARDIAN", true)).toBe(false);
    expect(can.authorLearningResources("STUDENT", true)).toBe(false);
  });
});

describe("can.authorLearningMedia", () => {
  it("is true for an authoring role only when both onDemandLearning and learningMedia hold", () => {
    expect(can.authorLearningMedia("SCHOOL_ADMIN", true, true)).toBe(true);
    expect(can.authorLearningMedia("BRANCH_ADMIN", true, true)).toBe(true);
    expect(can.authorLearningMedia("TEACHER", true, true)).toBe(true);
  });

  it("is false when learningMedia is off even though onDemandLearning is on", () => {
    expect(can.authorLearningMedia("SCHOOL_ADMIN", true, false)).toBe(false);
    expect(can.authorLearningMedia("TEACHER", true, false)).toBe(false);
  });

  it("is false when onDemandLearning is off even though learningMedia is on", () => {
    expect(can.authorLearningMedia("SCHOOL_ADMIN", false, true)).toBe(false);
  });

  it("is false for a non-authoring role regardless of either flag", () => {
    expect(can.authorLearningMedia("GUARDIAN", true, true)).toBe(false);
    expect(can.authorLearningMedia("STUDENT", true, true)).toBe(false);
    expect(can.authorLearningMedia(undefined, true, true)).toBe(false);
  });
});

describe("can.viewLearningCompletions", () => {
  it("follows authorLearningResources exactly, for every role", () => {
    const roles: (Role | undefined)[] = [
      "SYSTEM_ADMIN",
      "SCHOOL_ADMIN",
      "BRANCH_ADMIN",
      "TEACHER",
      "INVENTORY_MANAGER",
      "GUARDIAN",
      "STUDENT",
      undefined,
    ];
    for (const entitled of [true, false]) {
      for (const role of roles) {
        expect(can.viewLearningCompletions(role, entitled)).toBe(can.authorLearningResources(role, entitled));
      }
    }
  });

  it("lets a STUDENT or a TEACHER post comments, never an admin, and nobody unentitled", () => {
    expect(can.postLearningComments("STUDENT", true)).toBe(true);
    expect(can.postLearningComments("TEACHER", true)).toBe(true);
    expect(can.postLearningComments("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.postLearningComments("BRANCH_ADMIN", true)).toBe(false);
    expect(can.postLearningComments("TEACHER", false)).toBe(false);
  });

  it("is true for an authoring role when entitled, false for a STUDENT even when entitled", () => {
    expect(can.viewLearningCompletions("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.viewLearningCompletions("TEACHER", true)).toBe(true);
    expect(can.viewLearningCompletions("STUDENT", true)).toBe(false);
    expect(can.viewLearningCompletions("SCHOOL_ADMIN", false)).toBe(false);
  });
});

/**
 * Phase 35J: a `STUDENT` is denied every capability that isn't its own
 * (`viewStudentPortal`/`viewStudentTimetable`/
 * `viewStudentResources`/`viewStudentQuizzes`) or the one STUDENT-only write
 * (`postLearningComments`) - a sweep over the rest of the `can` object with
 * every gate deliberately forced open (`entitled`/`scope`/`onDemandLearning`/
 * `learningMedia` all `true`), so a future capability added to this file
 * without an explicit role check fails this test loudly rather than silently
 * admitting STUDENT.
 */
describe("can - a STUDENT is denied every staff/guardian capability", () => {
  const classTeacherScope: TeacherScope = { isClassTeacher: true };

  const staffAndGuardianChecks: Record<string, () => boolean> = {
    manageAcademics: () => can.manageAcademics("STUDENT"),
    viewSubjectCatalogue: () => can.viewSubjectCatalogue("STUDENT"),
    manageTeachers: () => can.manageTeachers("STUDENT"),
    manageBranches: () => can.manageBranches("STUDENT"),
    manageBranchAdmins: () => can.manageBranchAdmins("STUDENT"),
    selectBranch: () => can.selectBranch("STUDENT"),
    manageLevels: () => can.manageLevels("STUDENT"),
    deleteSubjects: () => can.deleteSubjects("STUDENT"),
    viewAttendance: () => can.viewAttendance("STUDENT", classTeacherScope),
    markAttendance: () => can.markAttendance("STUDENT", classTeacherScope),
    manageStudents: () => can.manageStudents("STUDENT"),
    viewStudentProfile: () => can.viewStudentProfile("STUDENT"),
    viewStudents: () => can.viewStudents("STUDENT"),
    managePromotions: () => can.managePromotions("STUDENT"),
    manageGuardians: () => can.manageGuardians("STUDENT"),
    manageStudentSubjects: () => can.manageStudentSubjects("STUDENT", classTeacherScope),
    manageStudentLogins: () => can.manageStudentLogins("STUDENT", classTeacherScope, true),
    viewBirthdays: () => can.viewBirthdays("STUDENT", classTeacherScope),
    viewClassBirthdays: () => can.viewClassBirthdays("STUDENT", true),
    manageGradingSystems: () => can.manageGradingSystems("STUDENT"),
    recordAssessments: () => can.recordAssessments("STUDENT"),
    viewResults: () => can.viewResults("STUDENT"),
    recordRemarks: () => can.recordRemarks("STUDENT", classTeacherScope),
    recordPrincipalRemark: () => can.recordPrincipalRemark("STUDENT"),
    publishResults: () => can.publishResults("STUDENT"),
    manageResultTemplates: () => can.manageResultTemplates("STUDENT"),
    manageReportSettings: () => can.manageReportSettings("STUDENT"),
    manageSchoolSettings: () => can.manageSchoolSettings("STUDENT"),
    viewReportSettings: () => can.viewReportSettings("STUDENT"),
    viewReports: () => can.viewReports("STUDENT"),
    viewWards: () => can.viewWards("STUDENT"),
    viewMessages: () => can.viewMessages("STUDENT", classTeacherScope, true),
    composeMessages: () => can.composeMessages("STUDENT", classTeacherScope, true),
    manageMyNotifications: () => can.manageMyNotifications("STUDENT", true),
    managePeriodGrid: () => can.managePeriodGrid("STUDENT", true),
    viewPeriodGrid: () => can.viewPeriodGrid("STUDENT", true),
    manageTimetable: () => can.manageTimetable("STUDENT", true),
    viewTimetable: () => can.viewTimetable("STUDENT", classTeacherScope, true),
    viewLessonNotes: () => can.viewLessonNotes("STUDENT", true),
    authorLessonNotes: () => can.authorLessonNotes("STUDENT", true),
    reviewLessonNotes: () => can.reviewLessonNotes("STUDENT", true),
    generateLessonNotesWithAi: () => can.generateLessonNotesWithAi("STUDENT", true),
    viewWardLessonNotes: () => can.viewWardLessonNotes("STUDENT", true),
    viewTakeHomeQuizzes: () => can.viewTakeHomeQuizzes("STUDENT", true),
    authorTakeHomeQuizzes: () => can.authorTakeHomeQuizzes("STUDENT", true),
    viewLearningResources: () => can.viewLearningResources("STUDENT", true),
    authorLearningResources: () => can.authorLearningResources("STUDENT", true),
    authorLearningMedia: () => can.authorLearningMedia("STUDENT", true, true),
    moderateLearningComments: () => can.moderateLearningComments("STUDENT", true),
    viewLearningCompletions: () => can.viewLearningCompletions("STUDENT", true),
    publishTakeHomeQuizResults: () => can.publishTakeHomeQuizResults("STUDENT", true),
    adjustTakeHomeQuizScore: () => can.adjustTakeHomeQuizScore("STUDENT", true),
    viewWardTakeHomeQuizzes: () => can.viewWardTakeHomeQuizzes("STUDENT", true),
    manageSupportContact: () => can.manageSupportContact("STUDENT"),
    viewSupportContact: () => can.viewSupportContact("STUDENT"),
    manageAiSettings: () => can.manageAiSettings("STUDENT"),
    manageNewsletters: () => can.manageNewsletters("STUDENT"),
    manageSchoolNewsletters: () => can.manageSchoolNewsletters("STUDENT", true),
    viewBilling: () => can.viewBilling("STUDENT", true),
    manageFees: () => can.manageFees("STUDENT", true),
    manageFeePrices: () => can.manageFeePrices("STUDENT", true),
    manageTransport: () => can.manageTransport("STUDENT", true),
    manageAdvanceBills: () => can.manageAdvanceBills("STUDENT", true),
    manageBillingSettings: () => can.manageBillingSettings("STUDENT", true),
    publishBills: () => can.publishBills("STUDENT", true),
    editStudentBills: () => can.editStudentBills("STUDENT", true),
    viewWardFees: () => can.viewWardFees("STUDENT", true),
    logWardPayment: () => can.logWardPayment("STUDENT", true),
    viewInventory: () => can.viewInventory("STUDENT"),
    manageInventoryCatalogue: () => can.manageInventoryCatalogue("STUDENT"),
    manageInventoryStock: () => can.manageInventoryStock("STUDENT"),
    manageRequisitions: () => can.manageRequisitions("STUDENT"),
    reviewRequisitions: () => can.reviewRequisitions("STUDENT"),
    viewInsights: () => can.viewInsights("STUDENT", true),
    recomputeInsights: () => can.recomputeInsights("STUDENT", true),
    manageInsightSettings: () => can.manageInsightSettings("STUDENT", true),
    draftRemarksWithAi: () => can.draftRemarksWithAi("STUDENT", true),
    useAgent: () => can.useAgent("STUDENT", true),
  };

  it.each(Object.entries(staffAndGuardianChecks))("%s is false for STUDENT", (_name, check) => {
    expect(check()).toBe(false);
  });
});

describe("can.manageFeePayments", () => {
  it("allows school and branch admins when billing is entitled", () => {
    expect(can.manageFeePayments("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.manageFeePayments("BRANCH_ADMIN", true)).toBe(true);
  });

  it("refuses every other role and an unentitled school", () => {
    expect(can.manageFeePayments("TEACHER", true)).toBe(false);
    expect(can.manageFeePayments("INVENTORY_MANAGER", true)).toBe(false);
    expect(can.manageFeePayments("GUARDIAN", true)).toBe(false);
    expect(can.manageFeePayments("SCHOOL_ADMIN", false)).toBe(false);
  });

  it("lets only school and branch admins delete a record-free student", () => {
    expect(can.deleteStudents("SCHOOL_ADMIN")).toBe(true);
    expect(can.deleteStudents("BRANCH_ADMIN")).toBe(true);
    expect(can.deleteStudents("TEACHER")).toBe(false);
    expect(can.deleteStudents("INVENTORY_MANAGER")).toBe(false);
    expect(can.deleteStudents(undefined)).toBe(false);
  });
  describe("plan billing (Phase C8)", () => {
    it("lets a CREATOR or SCHOOL_ADMIN pay for their own plan", () => {
      expect(can.manageSubscriptionBilling("CREATOR")).toBe(true);
      expect(can.manageSubscriptionBilling("SCHOOL_ADMIN")).toBe(true);
      expect(can.manageSubscriptionBilling("BRANCH_ADMIN")).toBe(false);
      expect(can.manageSubscriptionBilling("LEARNER")).toBe(false);
      expect(can.manageSubscriptionBilling(undefined)).toBe(false);
    });

    it("shows platform payments to the SYSTEM_ADMIN only", () => {
      expect(can.viewPlatformPayments("SYSTEM_ADMIN")).toBe(true);
      expect(can.viewPlatformPayments("SCHOOL_ADMIN")).toBe(false);
    });
  });

  describe("tutor learners (Phase C5)", () => {
    it("lets only a CREATOR manage learners", () => {
      expect(can.manageLearners("CREATOR")).toBe(true);
      expect(can.manageLearners("SCHOOL_ADMIN")).toBe(false);
      expect(can.manageLearners("LEARNER")).toBe(false);
    });

    it("opens the learner portal to a LEARNER only", () => {
      expect(can.viewLearnerPortal("LEARNER")).toBe(true);
      expect(can.viewLearnerPortal("STUDENT")).toBe(false);
    });

    it("shows a guardian Online classes only when they follow a tutor's learner", () => {
      expect(can.viewOnlineClasses("GUARDIAN", true)).toBe(true);
      expect(can.viewOnlineClasses("GUARDIAN", false)).toBe(false);
      expect(can.viewOnlineClasses("LEARNER", true)).toBe(false);
    });

    it("lets a tutor, learner or guardian into a live session, but only the first two publish", () => {
      for (const role of ["CREATOR", "LEARNER", "GUARDIAN"] as const) {
        expect(can.joinLiveSession(role)).toBe(true);
      }
      expect(can.joinLiveSession("STUDENT")).toBe(false);
      expect(can.joinLiveSession("SCHOOL_ADMIN")).toBe(false);
      expect(can.publishInLiveSession("CREATOR")).toBe(true);
      expect(can.publishInLiveSession("LEARNER")).toBe(true);
      expect(can.publishInLiveSession("GUARDIAN")).toBe(false);
    });
  });

  describe("class lesson notes (Phase C12)", () => {
    it("shows class lesson notes to an entitled tutor or guardian, and to every learner", () => {
      expect(can.viewClassLessonNotes("CREATOR", true)).toBe(true);
      expect(can.viewClassLessonNotes("CREATOR", false)).toBe(false);
      expect(can.viewClassLessonNotes("GUARDIAN", true)).toBe(true);
      expect(can.viewClassLessonNotes("GUARDIAN", false)).toBe(false);
      expect(can.viewClassLessonNotes("LEARNER", false)).toBe(true);
      expect(can.viewClassLessonNotes("TEACHER", true)).toBe(false);
    });

    it("lets only an entitled tutor write them", () => {
      expect(can.authorClassLessonNotes("CREATOR", true)).toBe(true);
      expect(can.authorClassLessonNotes("CREATOR", false)).toBe(false);
      expect(can.authorClassLessonNotes("LEARNER", true)).toBe(false);
      expect(can.authorClassLessonNotes("TEACHER", true)).toBe(false);
    });
  });
});

describe("class quizzes (tutors Phase C13)", () => {
  it("lets a learner always look, and a tutor or guardian only while entitled", () => {
    expect(can.viewClassQuizzes("LEARNER", false)).toBe(true);
    expect(can.viewClassQuizzes("CREATOR", true)).toBe(true);
    expect(can.viewClassQuizzes("CREATOR", false)).toBe(false);
    expect(can.viewClassQuizzes("GUARDIAN", true)).toBe(true);
    expect(can.viewClassQuizzes("GUARDIAN", false)).toBe(false);
    expect(can.viewClassQuizzes("TEACHER", true)).toBe(false);
  });

  it("leaves authoring to the entitled tutor and taking to the learner", () => {
    expect(can.authorClassQuizzes("CREATOR", true)).toBe(true);
    expect(can.authorClassQuizzes("CREATOR", false)).toBe(false);
    expect(can.authorClassQuizzes("TEACHER", true)).toBe(false);
    expect(can.takeClassQuizzes("LEARNER")).toBe(true);
    expect(can.takeClassQuizzes("GUARDIAN")).toBe(false);
    expect(can.takeClassQuizzes("CREATOR")).toBe(false);
  });
});

describe("class learning resources (tutors Phase C14)", () => {
  it("lets a learner always look, and a tutor or guardian only while entitled", () => {
    expect(can.viewClassResources("LEARNER", false)).toBe(true);
    expect(can.viewClassResources("CREATOR", true)).toBe(true);
    expect(can.viewClassResources("CREATOR", false)).toBe(false);
    expect(can.viewClassResources("GUARDIAN", true)).toBe(true);
    expect(can.viewClassResources("GUARDIAN", false)).toBe(false);
    expect(can.viewClassResources("STUDENT", true)).toBe(false);
  });

  it("leaves authoring to the entitled tutor and progress to the learner", () => {
    expect(can.authorClassResources("CREATOR", true)).toBe(true);
    expect(can.authorClassResources("CREATOR", false)).toBe(false);
    expect(can.authorClassResources("TEACHER", true)).toBe(false);
    expect(can.authorClassMedia("CREATOR", true)).toBe(true);
    expect(can.authorClassMedia("CREATOR", false)).toBe(false);
    expect(can.trackClassResources("LEARNER")).toBe(true);
    expect(can.trackClassResources("GUARDIAN")).toBe(false);
    expect(can.trackClassResources("CREATOR")).toBe(false);
  });
});

describe("can.viewClassReports", () => {
  const head: TeacherScope = { isClassTeacher: false, headOfLevelIds: ["level-primary"] };
  const subjectTeacher: TeacherScope = { isClassTeacher: false, headOfLevelIds: [] };

  it("admits academic admins regardless of the class assignment", () => {
    expect(can.viewClassReports("SCHOOL_ADMIN", null, false)).toBe(true);
    expect(can.viewClassReports("BRANCH_ADMIN", null, false)).toBe(true);
    expect(can.viewClassReports("TEACHER", head, false)).toBe(true);
  });

  it("admits a teacher only for a class they class-teach or assist", () => {
    expect(can.viewClassReports("TEACHER", subjectTeacher, true)).toBe(true);
    expect(can.viewClassReports("TEACHER", subjectTeacher, false)).toBe(false);
  });

  it("refuses every other role", () => {
    const others: Role[] = ["INVENTORY_MANAGER", "GUARDIAN", "STUDENT"];
    for (const role of others) {
      expect(can.viewClassReports(role, null, true)).toBe(false);
    }
  });
});

describe("can.manageStaffAttendance", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.manageStaffAttendance("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.manageStaffAttendance("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.manageStaffAttendance("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.manageStaffAttendance("BRANCH_ADMIN", false)).toBe(false);
  });

  it("is false for every other role, even when entitled", () => {
    expect(can.manageStaffAttendance("TEACHER", true)).toBe(false);
    expect(can.manageStaffAttendance("INVENTORY_MANAGER", true)).toBe(false);
    expect(can.manageStaffAttendance("GUARDIAN", true)).toBe(false);
    expect(can.manageStaffAttendance(undefined, true)).toBe(false);
  });
});

describe("can.viewInsights", () => {
  it("is true for entitled admins and teachers (a Head of Level is a TEACHER)", () => {
    expect(can.viewInsights("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.viewInsights("BRANCH_ADMIN", true)).toBe(true);
    expect(can.viewInsights("TEACHER", true)).toBe(true);
  });

  it("is false when the school isn't entitled", () => {
    expect(can.viewInsights("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.viewInsights("TEACHER", false)).toBe(false);
  });

  it("is false for every other role, even when entitled", () => {
    for (const role of ["INVENTORY_MANAGER", "GUARDIAN", "CREATOR", "LEARNER", "SYSTEM_ADMIN", undefined] as const) {
      expect(can.viewInsights(role, true)).toBe(false);
    }
  });
});

describe("can.recomputeInsights", () => {
  it("is true for an entitled SCHOOL_ADMIN or BRANCH_ADMIN", () => {
    expect(can.recomputeInsights("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.recomputeInsights("BRANCH_ADMIN", true)).toBe(true);
  });

  it("is false when not entitled, and for teachers and heads", () => {
    expect(can.recomputeInsights("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.recomputeInsights("TEACHER", true)).toBe(false);
    expect(can.recomputeInsights(undefined, true)).toBe(false);
  });
});

describe("can.manageInsightSettings", () => {
  it("is true only for an entitled SCHOOL_ADMIN", () => {
    expect(can.manageInsightSettings("SCHOOL_ADMIN", true)).toBe(true);
    expect(can.manageInsightSettings("SCHOOL_ADMIN", false)).toBe(false);
    expect(can.manageInsightSettings("BRANCH_ADMIN", true)).toBe(false);
    expect(can.manageInsightSettings("TEACHER", true)).toBe(false);
  });
});

describe("can.useAgent", () => {
  it.each(["SCHOOL_ADMIN", "BRANCH_ADMIN", "TEACHER", "CREATOR"] as const)("allows an entitled %s only", (role) => {
    expect(can.useAgent(role, true)).toBe(true);
    expect(can.useAgent(role, false)).toBe(false);
  });

  it.each(["SYSTEM_ADMIN", "INVENTORY_MANAGER", "GUARDIAN", "STUDENT", "LEARNER", undefined] as const)(
    "refuses %s",
    (role) => {
      expect(can.useAgent(role, true)).toBe(false);
    },
  );
});

describe("can.draftRemarksWithAi", () => {
  it("is true only for an entitled TEACHER - the class teacher's remark writer", () => {
    expect(can.draftRemarksWithAi("TEACHER", true)).toBe(true);
    expect(can.draftRemarksWithAi("TEACHER", false)).toBe(false);
  });

  it("is false for admins, who never write the class teacher's remark", () => {
    expect(can.draftRemarksWithAi("SCHOOL_ADMIN", true)).toBe(false);
    expect(can.draftRemarksWithAi("BRANCH_ADMIN", true)).toBe(false);
    expect(can.draftRemarksWithAi("GUARDIAN", true)).toBe(false);
    expect(can.draftRemarksWithAi(undefined, true)).toBe(false);
  });
});
