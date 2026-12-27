import { beforeEach, describe, expect, it, vi } from "vitest";
import * as billing from "@/api/billing";
import * as branches from "@/api/branches";
import * as classes from "@/api/classes";
import * as communication from "@/api/communication";
import * as guardians from "@/api/guardians";
import * as levels from "@/api/levels";
import * as me from "@/api/me";
import * as sessions from "@/api/sessions";
import * as students from "@/api/students";
import type { Role } from "@/api/types";
import * as users from "@/api/users";
import { doTools } from "@/features/agent/doTools";
import type { DoContext } from "@/features/agent/doTools/records";
import type { Proposal } from "@/features/agent/runAgent";

vi.mock("@/api/billing");
vi.mock("@/api/branches");
vi.mock("@/api/classes");
vi.mock("@/api/communication");
vi.mock("@/api/guardians");
vi.mock("@/api/levels");
vi.mock("@/api/me");
vi.mock("@/api/sessions");
vi.mock("@/api/students");
vi.mock("@/api/subjects");
vi.mock("@/api/users");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ADA, TERM, TUITION, LUNCH, LEVEL, ROOM, ROOM_B, SESSION, BRANCH, MUM] = Array.from(
  { length: 10 },
  (_, index) => id(index + 1),
);

const PRIVATE = {
  address: "12 SECRET Street",
  phone: "SECRET-0803",
  photoFileId: "SECRET-file",
  allergies: "SECRET nuts",
  dateOfBirth: "2016-05-04",
};

/** The API leaves null fields out. */
const asSent = <T>(view: T): T =>
  JSON.parse(JSON.stringify(view), (_, value: unknown) => value ?? undefined) as T;

const page = <T>(...content: T[]) => ({
  content,
  totalElements: content.length,
  totalPages: 1,
  number: 0,
  size: 200,
});

const ada = {
  id: ADA,
  branchId: BRANCH,
  firstName: "Ada",
  lastName: "Obi",
  otherName: "Grace",
  fullName: "Ada Grace Obi",
  admissionNumber: "SCH/1",
  gender: "FEMALE",
  admissionDate: "2024-09-01",
  status: "ACTIVE",
  currentClassId: ROOM,
  currentClassName: "Primary 1A",
  currentLevelId: LEVEL,
  currentLevelName: "Primary 1",
  currentSessionId: SESSION,
  loginStatus: "NONE",
  ...PRIVATE,
} as unknown as students.StudentView;

const mum = {
  id: MUM,
  fullName: "Mary Obi",
  firstName: "Mary",
  lastName: "Obi",
  email: "mary.secret@mail.com",
  active: true,
  ...PRIVATE,
} as unknown as guardians.GuardianView;

function feeRow(feeId: string, feeName: string, extra: Partial<billing.StudentBillFeeRow> = {}) {
  return {
    feeId,
    feeName,
    compulsory: true,
    applicableThisTerm: true,
    standardAmount: 50_000,
    selected: false,
    overrideAmount: null,
    thisTermOnly: false,
    effectiveAmount: 50_000,
    ...extra,
  };
}

const adjustments = (extra = {}) =>
  ({
    studentId: ADA,
    studentName: "Ada Grace Obi",
    admissionNumber: "SCH/1",
    levelName: "Primary 1",
    termId: TERM,
    termName: "First Term",
    sessionName: "2026/2027",
    currency: "NGN",
    published: false,
    advance: false,
    fees: [
      feeRow(TUITION, "Tuition"),
      feeRow(LUNCH, "Lunch", { compulsory: false, selected: true, overrideAmount: 900 }),
      feeRow(id(20), "Trip", { compulsory: false, effectiveAmount: null }),
    ],
    extras: [
      { id: "x2", label: "Locker", amount: 300, thisTermOnly: true, position: 1 },
      { id: "x1", label: "Badge", amount: 100, thisTermOnly: false, position: 0 },
    ],
    transport: { routeId: "route-1", direction: "ONE_WAY" },
    ...extra,
  }) as unknown as billing.StudentBillAdjustmentsView;

const ADMIN: DoContext = {
  role: "SCHOOL_ADMIN",
  scope: null,
  billing: true,
  communication: true,
  plan: null,
  openPath: async () => undefined,
};

function tool(name: string, context = ADMIN) {
  const found = doTools(context).find((candidate) => candidate.name === name);
  if (!found) {
    throw new Error(`No tool ${name}`);
  }
  return found;
}

async function propose(name: string, args: object, context = ADMIN): Promise<Proposal> {
  const found = tool(name, context);
  if (!("propose" in found)) {
    throw new Error(`${name} is not a change`);
  }
  return found.propose(args as Record<string, unknown>);
}

async function look(name: string, args: object = {}, context = ADMIN): Promise<string> {
  const found = tool(name, context);
  if (!("run" in found)) {
    throw new Error(`${name} is not a look-up`);
  }
  const result = await found.run(args as Record<string, unknown>);
  return typeof result === "string" ? result : result.result;
}

const discount = { student_id: ADA, term_id: TERM, fee_id: TUITION };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(billing.getStudentBillAdjustments).mockResolvedValue(asSent(adjustments()));
  vi.mocked(students.getStudent).mockResolvedValue(ada);
  vi.mocked(students.listStudentGuardians).mockResolvedValue([]);
  vi.mocked(sessions.listSessions).mockResolvedValue(
    page({ id: SESSION, name: "2026/2027", current: true } as sessions.AcademicSessionView),
  );
  vi.mocked(branches.listBranches).mockResolvedValue(
    page({ id: BRANCH, name: "Main", status: "ACTIVE" } as branches.BranchView),
  );
  vi.mocked(levels.listLevels).mockResolvedValue([
    { id: LEVEL, displayName: "Primary 1", status: "ACTIVE" } as levels.LevelView,
  ]);
});

describe("who gets which tools", () => {
  const names = (context: Partial<DoContext> & { role: Role }) =>
    doTools({ ...ADMIN, ...context }).map((candidate) => candidate.name);

  it("limits each role to what its screens allow", () => {
    expect(names({ role: "SCHOOL_ADMIN" })).toEqual(
      expect.arrayContaining(["create_fee_item", "adjust_student_fee", "register_student"]),
    );
    expect(names({ role: "SCHOOL_ADMIN" })).toContain("add_teacher");
    expect(names({ role: "SCHOOL_ADMIN" })).not.toContain("message_parents");

    const branchAdmin = names({ role: "BRANCH_ADMIN" });
    expect(branchAdmin).toContain("set_fee_price");
    expect(branchAdmin).toContain("add_teacher");
    expect(branchAdmin).not.toContain("create_fee_item");
    expect(branchAdmin).not.toContain("update_fee_item");

    const tutor = names({ role: "CREATOR" });
    expect(tutor).toContain("add_session");
    expect(tutor.filter((name) => /fee|bill|student|teacher/.test(name))).toEqual([]);
    expect(names({ role: "SCHOOL_ADMIN" })).not.toContain("add_session");
  });

  it("gives a teacher only what their assignments allow", () => {
    const own = ["my_classes", "find_in_my_classes"];
    expect(names({ role: "TEACHER", scope: { isClassTeacher: false } })).toEqual(own);
    expect(names({ role: "TEACHER", scope: { isClassTeacher: true } })).toEqual([
      ...own,
      "message_parents",
    ]);
    const head = names({
      role: "TEACHER",
      scope: { isClassTeacher: false, headOfLevelIds: [LEVEL] },
    });
    expect(head).toContain("create_subject");
    expect(head).not.toContain("add_teacher");
    expect(head).not.toContain("find_student");
    expect(head).not.toContain("adjust_student_fee");
  });

  it("offers nothing outside the school's package", () => {
    const without = names({ role: "SCHOOL_ADMIN", billing: false });
    expect(without.filter((name) => /fee|bill|invoice/.test(name))).toEqual([]);
    expect(
      names({ role: "TEACHER", scope: { isClassTeacher: true }, communication: false }),
    ).not.toContain("message_parents");
  });

  it("leaves room for the chat within the backend's limits", () => {
    const tools = doTools(ADMIN);
    expect(tools.length).toBeLessThanOrEqual(36);
    expect(JSON.stringify(tools).length).toBeLessThan(15_000);
  });
});

describe("adjust_student_fee", () => {
  it("takes a percentage off and sends everything else on the bill back unchanged", async () => {
    const proposal = await propose("adjust_student_fee", { ...discount, percent_off: 10 });
    expect(proposal.rows).toContainEqual({
      label: "Tuition",
      before: "₦50,000.00",
      after: "₦45,000.00",
    });
    expect(billing.saveStudentBillAdjustments).not.toHaveBeenCalled();

    await proposal.save("");
    expect(billing.saveStudentBillAdjustments).toHaveBeenCalledWith(
      ADA,
      TERM,
      [
        { feeId: TUITION, selected: false, overrideAmount: 45_000, thisTermOnly: true },
        { feeId: LUNCH, selected: true, overrideAmount: 900, thisTermOnly: false },
      ],
      [
        { label: "Badge", amount: 100, thisTermOnly: false },
        { label: "Locker", amount: 300, thisTermOnly: true },
      ],
      "route-1",
      "ONE_WAY",
    );
  });

  it("warns when the bill is published", async () => {
    vi.mocked(billing.getStudentBillAdjustments).mockResolvedValue(
      asSent(adjustments({ published: true })),
    );
    const { notes } = await propose("adjust_student_fee", { ...discount, amount_off: 5_000 });
    expect(notes[0]).toContain("already published");
  });

  it.each([
    [{ percent_off: 10, new_amount: 5 }, /exactly one/],
    [{}, /exactly one/],
    [{ percent_off: 120 }, /from 0.01 to 100/],
    [{ amount_off: 60_000 }, /more than the price/],
    [{ percent_off: "10" }, /must be a number/],
    [{ new_amount: 1, fee_id: id(20) }, /optional/],
    [{ new_amount: 1, fee_id: id(99) }, /not one of/],
    [{ new_amount: 1, student_id: "../../users" }, /must be an id/],
  ])("refuses %j", async (args, message) => {
    await expect(propose("adjust_student_fee", { ...discount, ...args })).rejects.toThrow(message);
  });
});

describe("other full-replace saves", () => {
  it("keeps the pupil's saved address and every field not mentioned", async () => {
    vi.mocked(students.updateStudent).mockResolvedValue(ada);
    const proposal = await propose("update_student", { student_id: ADA, last_name: "Okafor" });
    expect(proposal.rows).toEqual([{ label: "Last name", before: "Obi", after: "Okafor" }]);
    const { forModel, message } = await proposal.save("");
    expect(students.updateStudent).toHaveBeenCalledWith(ADA, {
      firstName: "Ada",
      lastName: "Okafor",
      otherName: "Grace",
      gender: "FEMALE",
      dateOfBirth: PRIVATE.dateOfBirth,
      admissionDate: "2024-09-01",
      admissionNumber: "SCH/1",
      address: PRIVATE.address,
    });
    expect(`${message}${forModel}`).not.toContain("SECRET");
  });

  it("keeps a fee's other settings", async () => {
    vi.mocked(billing.listFees).mockResolvedValue([
      {
        id: TUITION,
        kind: "STANDARD",
        name: "Tuition",
        description: "Note",
        applicability: "TERMLY",
        termNumbers: [1, 2, 3],
        levels: [{ levelId: LEVEL, levelName: "Primary 1" }],
        compulsory: true,
        active: true,
        position: 4,
        priceVariesByTerm: true,
      } as billing.FeeView,
    ]);
    const proposal = await propose("update_fee_item", { fee_id: TUITION, name: "School fees" });
    await proposal.save("");
    expect(billing.updateFee).toHaveBeenCalledWith(TUITION, {
      kind: "STANDARD",
      name: "School fees",
      description: "Note",
      applicability: "TERMLY",
      termNumbers: [1, 2, 3],
      levelIds: [LEVEL],
      compulsory: true,
      active: true,
      position: 4,
      priceVariesByTerm: true,
    });
  });
});

describe("set_fee_price", () => {
  beforeEach(() => {
    vi.mocked(billing.getFeePriceGrid).mockResolvedValue({
      branchName: "Main",
      sessionName: "2026/2027",
      levels: [{ levelId: LEVEL, levelName: "Primary 1" }],
      fees: [
        {
          feeId: TUITION,
          feeName: "Tuition",
          termNumbers: [1, 2],
          priceVariesByTerm: true,
          applicableLevelIds: [LEVEL],
          prices: [{ levelId: LEVEL, termNumber: 1, amount: 100 }],
        },
      ],
    } as unknown as billing.FeePriceGridView);
    vi.mocked(billing.getBillingSettings).mockResolvedValue({
      currency: "NGN",
    } as billing.BillingSettingsView);
    vi.mocked(sessions.listTerms).mockResolvedValue([
      { id: TERM, termNumber: 1 } as sessions.TermView,
      { id: id(31), termNumber: 3 } as sessions.TermView,
    ]);
    vi.mocked(billing.getBillPublication).mockResolvedValue({
      published: true,
      termName: "First Term",
    } as billing.BillPublicationView);
  });

  it("shows each price, checks only the fee's own terms and reports a partial save", async () => {
    const args = { fee_id: TUITION, class_ids: [LEVEL], amount: 200 };
    const proposal = await propose("set_fee_price", args);
    expect(proposal.rows.slice(2)).toEqual([
      { label: "Primary 1, term 1", before: "₦100.00", after: "₦200.00" },
      { label: "Primary 1, term 2", before: "Not set", after: "₦200.00" },
    ]);
    expect(billing.getBillPublication).toHaveBeenCalledTimes(1);
    expect(proposal.notes[0]).toContain("every pupil");
    expect(proposal.notes[1]).toContain("First Term");

    const outcome = { feeId: TUITION, levelId: LEVEL, message: null };
    vi.mocked(billing.saveFeePrices).mockResolvedValue({
      outcomes: [
        { ...outcome, termNumber: 1, success: true },
        { ...outcome, termNumber: 2, success: false, message: "Locked." },
      ],
    });
    expect((await proposal.save("")).message).toBe(
      "1 of 2 prices were set. Not saved: Primary 1, term 2: Locked.",
    );
  });
});

describe("set_fee_price for one price all session", () => {
  it("shows the price already set, and names a class that failed", async () => {
    vi.mocked(billing.getFeePriceGrid).mockResolvedValue({
      branchName: "Main",
      sessionName: "2026/2027",
      levels: [{ levelId: LEVEL, levelName: "Primary 1" }],
      fees: [
        {
          feeId: TUITION,
          feeName: "Tuition",
          priceVariesByTerm: false,
          applicableLevelIds: [LEVEL],
          prices: [{ levelId: LEVEL, amount: 100 }],
        },
      ],
    } as unknown as billing.FeePriceGridView);
    vi.mocked(billing.getBillingSettings).mockResolvedValue({
      currency: "NGN",
    } as billing.BillingSettingsView);
    vi.mocked(sessions.listTerms).mockResolvedValue([]);
    vi.mocked(billing.saveFeePrices).mockResolvedValue({
      outcomes: [{ levelId: LEVEL, success: false } as billing.FeePriceRowOutcome],
    });
    const proposal = await propose("set_fee_price", {
      fee_id: TUITION,
      class_ids: [LEVEL],
      amount: 200,
    });
    expect(proposal.rows[2]).toEqual({
      label: "Primary 1",
      before: "₦100.00",
      after: "₦200.00",
    });
    await expect(proposal.save("")).rejects.toThrow("Primary 1: not saved");
  });
});

describe("pupils and guardians", () => {
  it("finds a pupil by full name, which the API can't match itself", async () => {
    vi.mocked(students.listStudents).mockResolvedValue(
      page(ada, { ...ada, id: id(40), fullName: "Ada Bello", admissionNumber: "SCH/2" }),
    );
    const result = await look("find_student", { search: "ada obi" });
    expect(result).toContain(ADA);
    expect(result).not.toContain("Bello");
  });

  it("marks the pupil with exactly the name given, among similar ones", async () => {
    vi.mocked(students.listStudents).mockResolvedValue(
      page(
        { ...ada, id: id(40), fullName: "Adaeze Obi", admissionNumber: "SCH/2" },
        { ...ada, fullName: "Ada Obi" },
      ),
    );
    const lines = (await look("find_student", { search: "ada obi" })).split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).not.toContain("exact_name");
    expect(lines[1]).toContain("exact_name: true");
  });

  it("moves a pupil within the session, and places them in another", async () => {
    vi.mocked(classes.getClass).mockResolvedValue({
      id: ROOM_B,
      name: "Primary 1B",
      levelId: LEVEL,
      branchId: BRANCH,
    } as classes.SchoolClassView);
    const args = { student_id: ADA, classroom_id: ROOM_B };
    await (await propose("place_student", args)).save("");
    expect(students.transferStudentClass).toHaveBeenCalledWith(ADA, ROOM_B);

    vi.mocked(students.getStudent).mockResolvedValue({ ...ada, currentSessionId: id(50) });
    vi.mocked(students.placeStudents).mockResolvedValue({
      outcomes: [{ studentId: ADA, success: false, message: "No space." }],
    });
    await expect((await propose("place_student", args)).save("")).rejects.toThrow("No space.");
  });

  it("returns a temporary password for the card only", async () => {
    vi.mocked(guardians.createGuardian).mockResolvedValue({
      guardian: mum,
      temporaryPassword: "SECRET-pw",
      outcome: "CREATED",
    });
    const proposal = await propose("add_guardian", {
      first_name: "Mary",
      last_name: "Obi",
      email: "mary@mail.com",
      student_id: ADA,
      relationship: "MOTHER",
    });
    expect(proposal.notes[0]).toContain("emailed");
    const { credentials, ...told } = await proposal.save("");
    expect(credentials?.temporaryPassword).toBe("SECRET-pw");
    expect(JSON.stringify(told)).not.toMatch(/SECRET/i);
  });
});

describe("add_teacher", () => {
  const args = { first_name: "Jane", last_name: "Doe", email: "jane@mail.com", phone: "0803" };
  const request = { firstName: "Jane", lastName: "Doe", email: "jane@mail.com", phone: "0803" };

  beforeEach(() => {
    vi.mocked(users.createTeacher).mockResolvedValue({
      user: { id: id(60) },
      temporaryPassword: "SECRET-pw",
    } as users.CreateUserResult);
  });

  it("creates the account only once confirmed, and keeps the password on the card", async () => {
    const proposal = await propose("add_teacher", args);
    expect(proposal.rows).toContainEqual({ label: "Branch", after: "Main" });
    expect(proposal.notes[0]).toContain("emailed");
    expect(users.createTeacher).not.toHaveBeenCalled();

    const { credentials, ...told } = await proposal.save("");
    expect(users.createTeacher).toHaveBeenCalledWith({ ...request, branchId: BRANCH });
    expect(credentials).toEqual({ email: "jane@mail.com", temporaryPassword: "SECRET-pw" });
    expect(told.forModel).toContain(id(60));
    expect(JSON.stringify(told)).not.toContain("SECRET");
  });

  it("asks which branch when there are several", async () => {
    vi.mocked(branches.listBranches).mockResolvedValue(
      page(
        { id: BRANCH, name: "Main", status: "ACTIVE" } as branches.BranchView,
        { id: id(61), name: "Annex", status: "ACTIVE" } as branches.BranchView,
      ),
    );
    await expect(propose("add_teacher", args)).rejects.toThrow(/which branch.*Main.*Annex/);
  });

  it("leaves a branch admin's branch to the server", async () => {
    const proposal = await propose("add_teacher", args, { ...ADMIN, role: "BRANCH_ADMIN" });
    await proposal.save("");
    expect(users.createTeacher).toHaveBeenCalledWith({ ...request, branchId: undefined });
    expect(branches.listBranches).not.toHaveBeenCalled();
  });

  it("refuses an invalid email", async () => {
    await expect(propose("add_teacher", { ...args, email: "jane" })).rejects.toThrow(/valid email/);
  });
});

describe("message_parents", () => {
  const TEACHER: DoContext = { ...ADMIN, role: "TEACHER", scope: { isClassTeacher: true } };
  const args = { classroom_id: ROOM, whole_class: true, message: "Hello" };
  const room = { classId: ROOM, className: "Primary 1A", isClassTeacher: true };

  beforeEach(() => {
    vi.mocked(me.listMyClasses).mockResolvedValue([room as me.TeacherClassView]);
    vi.mocked(me.listClassRoster).mockResolvedValue([
      { studentId: ADA, fullName: "Ada Obi", admissionNumber: "SCH/1" } as me.RosterStudentView,
    ]);
  });

  it("sends the teacher's edited text", async () => {
    vi.mocked(communication.startThreads).mockResolvedValue({
      outcomes: [{ studentId: ADA, success: true }],
    });
    const proposal = await propose("message_parents", args, TEACHER);
    expect(proposal.text).toBe("Hello");
    await proposal.save("Hello, edited");
    expect(vi.mocked(communication.startThreads).mock.calls[0].slice(2)).toEqual([
      "GENERAL",
      "Hello, edited",
      [ADA],
    ]);
  });

  it("refuses a classroom they only teach a subject in", async () => {
    vi.mocked(me.listMyClasses).mockResolvedValue([
      { ...room, isClassTeacher: false } as me.TeacherClassView,
    ]);
    await expect(propose("message_parents", args, TEACHER)).rejects.toThrow(/class teacher/);
  });
});

describe("link_guardian", () => {
  const link = { guardian_id: mum.id, student_id: ADA, relationship: "MOTHER" };

  it("links a guardian a branch admin can find but not open", async () => {
    vi.mocked(guardians.listGuardians).mockResolvedValue(page(mum));
    vi.mocked(guardians.getGuardian).mockRejectedValue(new Error("Guardian not found"));
    const proposal = await propose("link_guardian", { ...link, guardian_name: mum.fullName });
    expect(proposal.rows[0].after).toContain(mum.fullName);
    await proposal.save("");
    expect(guardians.linkGuardianToStudent).toHaveBeenCalledWith(mum.id, ADA, "MOTHER");
  });

  it("refuses an id that doesn't belong to the name", async () => {
    vi.mocked(guardians.listGuardians).mockResolvedValue(page(mum));
    await expect(
      propose("link_guardian", { ...link, guardian_id: TERM, guardian_name: mum.fullName }),
    ).rejects.toThrow("Use find_guardian again");
  });
});

describe("privacy", () => {
  it("never puts private details in a look-up result", async () => {
    vi.mocked(students.listStudents).mockResolvedValue(page(ada));
    vi.mocked(guardians.listGuardians).mockResolvedValue(page(mum));
    vi.mocked(billing.getStudentBill).mockResolvedValue({
      studentName: "Ada Obi",
      currency: "NGN",
      chargedLines: [{ feeId: TUITION, feeName: "Tuition", amount: 50_000 }],
      total: 50_000,
      bankAccounts: [{ accountNumber: "SECRET-1" }],
      instructions: "SECRET",
    } as unknown as billing.BillView);
    const results = [
      await look("find_student", { search: "Ada" }),
      await look("find_guardian", { search: "Obi" }),
      await look("view_bill", { student_id: ADA, term_id: TERM }),
      await look("draft_invoice", { student_id: ADA, term_id: TERM }),
    ].join("\n");
    expect(results).toContain("ma***@mail.com");
    expect(results).toContain("₦50,000.00");
    expect(results).not.toMatch(/SECRET/i);
    expect(results).not.toContain(PRIVATE.dateOfBirth);
  });
});
