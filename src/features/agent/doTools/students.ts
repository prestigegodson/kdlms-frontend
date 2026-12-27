import { getClass } from "@/api/classes";
import { createGuardian, linkGuardianToStudent } from "@/api/guardians";
import {
  getStudent,
  listStudentGuardians,
  placeStudents,
  registerStudent,
  transferStudentClass,
  updateStudent,
  type UpdateStudentRequest,
} from "@/api/students";
import { can } from "@/auth/permissions";
import { changedRows } from "@/features/agent/doTools/fees";
import { findGuardians } from "@/features/agent/doTools/lookups";
import {
  activeBranches,
  type DoContext,
  pupilLabel,
  sessionFor,
} from "@/features/agent/doTools/records";
import type { AgentTool, Proposal } from "@/features/agent/runAgent";
import {
  type Args,
  choice,
  maskEmail,
  optionalChoice,
  optionalDate,
  optionalId,
  optionalText,
  required,
  requiredEmail,
  requiredId,
  requiredText,
  schema,
  text,
  ToolError,
} from "@/features/agent/toolArgs";
import { formatLongDate } from "@/utils/date";

const GENDERS = ["FEMALE", "MALE"] as const;
const RELATIONSHIPS = ["FATHER", "MOTHER", "GUARDIAN", "OTHER"] as const;
const RELATIONSHIP = choice(RELATIONSHIPS, "The guardian's relationship to the pupil");

const sentenceCase = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

export function studentTools({ role }: DoContext): AgentTool[] {
  const tools: AgentTool[] = [];

  if (can.manageStudents(role)) {
    tools.push(
      {
        name: "register_student",
        description:
          "Propose registering a new pupil. Use find_student first to check they are not already registered. Never guess the gender. Only the name, gender and classroom are needed, so do not ask for the rest. Address and medical details are added later on the pupil's page.",
        parameters: schema(
          {
            classroom_id: text("From list_classes_and_terms"),
            first_name: text("First name"),
            last_name: text("Last name"),
            other_name: text("Middle name"),
            gender: choice(GENDERS, "Gender"),
            date_of_birth: text("YYYY-MM-DD"),
            admission_date: text("YYYY-MM-DD. Defaults to today"),
            admission_number: text("Leave out to generate one"),
          },
          ["classroom_id", "first_name", "last_name", "gender"],
        ),
        propose: (args) => proposeRegistration(role, args),
      },
      {
        name: "update_student",
        description:
          "Propose changes to a pupil's basic details. Pass only what should change. Address and medical details are changed on the pupil's page.",
        parameters: schema(
          {
            student_id: text("From find_student"),
            first_name: text("New first name"),
            last_name: text("New last name"),
            other_name: text("New middle name"),
            gender: choice(GENDERS, "New gender"),
            date_of_birth: text("YYYY-MM-DD"),
            admission_date: text("YYYY-MM-DD"),
            admission_number: text("New admission number"),
          },
          ["student_id"],
        ),
        propose: proposeStudentUpdate,
      },
    );
  }

  if (can.managePromotions(role)) {
    tools.push({
      name: "place_student",
      description:
        "Propose moving a pupil to another classroom of the same class, or placing them in a classroom for a session they are not in yet.",
      parameters: schema(
        {
          student_id: text("From find_student"),
          classroom_id: text("Where they should go, from list_classes_and_terms"),
          session_id: text("Defaults to the current session"),
        },
        ["student_id", "classroom_id"],
      ),
      propose: proposePlacement,
    });
  }

  if (can.manageGuardians(role)) {
    tools.push(
      {
        name: "add_guardian",
        description:
          "Propose a new guardian account, and link it to a pupil if student_id is given. Use find_guardian first to check they are not already added. Phone and address are added later on the Guardians page.",
        parameters: schema(
          {
            first_name: text("First name"),
            last_name: text("Last name"),
            email: text("Their email, which they sign in with"),
            student_id: text("From find_student"),
            relationship: RELATIONSHIP,
          },
          ["first_name", "last_name", "email"],
        ),
        propose: proposeGuardian,
      },
      {
        name: "link_guardian",
        description: "Propose linking an existing guardian to a pupil.",
        parameters: schema(
          {
            guardian_id: text("From find_guardian"),
            guardian_name: text("Their name, from find_guardian"),
            student_id: text("From find_student"),
            relationship: RELATIONSHIP,
          },
          ["guardian_id", "guardian_name", "student_id", "relationship"],
        ),
        propose: proposeLink,
      },
    );
  }

  return tools;
}

async function proposeRegistration(role: DoContext["role"], args: Args): Promise<Proposal> {
  const firstName = requiredText(args, "first_name", 100);
  const lastName = requiredText(args, "last_name", 100);
  const otherName = optionalText(args, "other_name", 100);
  const gender = required(optionalChoice(args, "gender", GENDERS), "gender");
  const dateOfBirth = optionalDate(args, "date_of_birth");
  const admissionDate = optionalDate(args, "admission_date");
  const admissionNumber = optionalText(args, "admission_number", 50);
  const [classroom, branches] = await Promise.all([
    getClass(requiredId(args, "classroom_id")),
    can.selectBranch(role) ? activeBranches() : [],
  ]);
  const branch = branches.find((candidate) => candidate.id === classroom.branchId);
  return {
    title: "Register pupil",
    rows: [
      { label: "First name", after: firstName },
      { label: "Last name", after: lastName },
      ...(otherName ? [{ label: "Other name", after: otherName }] : []),
      { label: "Gender", after: sentenceCase(gender) },
      ...(dateOfBirth ? [{ label: "Date of birth", after: formatLongDate(dateOfBirth) }] : []),
      { label: "Classroom", after: classroom.name },
      ...(branch ? [{ label: "Branch", after: branch.name }] : []),
      { label: "Admission date", after: admissionDate ? formatLongDate(admissionDate) : "Today" },
      { label: "Admission number", after: admissionNumber ?? "Generated automatically" },
    ],
    notes: [],
    confirmLabel: "Confirm",
    save: async () => {
      const student = await registerStudent({
        branchId: classroom.branchId,
        classId: classroom.id,
        firstName,
        lastName,
        otherName,
        gender,
        dateOfBirth,
        admissionDate,
        admissionNumber,
      });
      return {
        message: `${pupilLabel(student)} was registered.`,
        forModel: `student_id: ${student.id}`,
      };
    },
  };
}

async function proposeStudentUpdate(args: Args): Promise<Proposal> {
  const student = await getStudent(requiredId(args, "student_id"));
  const request: UpdateStudentRequest = {
    firstName: optionalText(args, "first_name", 100) ?? student.firstName,
    lastName: optionalText(args, "last_name", 100) ?? student.lastName,
    otherName: optionalText(args, "other_name", 100) ?? student.otherName,
    gender: optionalChoice(args, "gender", GENDERS) ?? student.gender,
    dateOfBirth: optionalDate(args, "date_of_birth") ?? student.dateOfBirth,
    admissionDate: optionalDate(args, "admission_date") ?? student.admissionDate,
    admissionNumber: optionalText(args, "admission_number", 50) ?? student.admissionNumber,
    // Not something the Agent changes, but leaving it out would clear it.
    address: student.address,
  };
  const date = (value?: string) => (value ? formatLongDate(value) : "");
  return {
    title: `Change pupil: ${pupilLabel(student)}`,
    rows: changedRows([
      ["First name", student.firstName, request.firstName],
      ["Last name", student.lastName, request.lastName],
      ["Other name", student.otherName ?? "", request.otherName ?? ""],
      ["Gender", sentenceCase(student.gender), sentenceCase(request.gender)],
      ["Date of birth", date(student.dateOfBirth), date(request.dateOfBirth)],
      ["Admission date", date(student.admissionDate), date(request.admissionDate)],
      ["Admission number", student.admissionNumber, request.admissionNumber ?? ""],
    ]),
    notes: [],
    confirmLabel: "Confirm",
    save: async () => {
      const saved = await updateStudent(student.id, request);
      return { message: `${pupilLabel(saved)} was changed.` };
    },
  };
}

async function proposePlacement(args: Args): Promise<Proposal> {
  const [student, classroom, session] = await Promise.all([
    getStudent(requiredId(args, "student_id")),
    getClass(requiredId(args, "classroom_id")),
    sessionFor(args),
  ]);
  const sameSession = student.currentSessionId === session.id;
  if (sameSession && student.currentClassId === classroom.id) {
    throw new ToolError(`${student.fullName} is already in ${classroom.name}.`);
  }
  if (sameSession && student.currentLevelId !== classroom.levelId) {
    throw new ToolError(
      `${student.fullName} is already in ${student.currentLevelName} for ${session.name}. During a session a pupil can only move to another classroom of the same class.`,
    );
  }
  if (sameSession && student.branchId !== classroom.branchId) {
    throw new ToolError("During a session a pupil can't move to another branch.");
  }
  return {
    title: sameSession ? "Move pupil" : "Place pupil",
    rows: [
      { label: "Pupil", after: pupilLabel(student) },
      { label: "Session", after: session.name },
      {
        label: "Classroom",
        before: student.currentClassName ?? "None",
        after: classroom.name,
      },
    ],
    notes: sameSession ? [] : ["This ends the pupil's current enrolment, if they have one."],
    confirmLabel: "Confirm",
    save: async () => {
      if (sameSession) {
        await transferStudentClass(student.id, classroom.id);
      } else {
        const { outcomes } = await placeStudents({
          targetClassId: classroom.id,
          sessionId: session.id,
          studentIds: [student.id],
        });
        if (!outcomes[0]?.success) {
          throw new ToolError(outcomes[0]?.message ?? "The pupil could not be placed.");
        }
      }
      return { message: `${student.fullName} is now in ${classroom.name} for ${session.name}.` };
    },
  };
}

async function proposeGuardian(args: Args): Promise<Proposal> {
  const firstName = requiredText(args, "first_name", 100);
  const lastName = requiredText(args, "last_name", 100);
  const email = requiredEmail(args, "email");
  const studentId = optionalId(args, "student_id");
  const student = studentId ? await getStudent(studentId) : undefined;
  const relationship = student
    ? required(optionalChoice(args, "relationship", RELATIONSHIPS), "relationship")
    : undefined;
  return {
    title: "Add guardian",
    rows: [
      { label: "Name", after: `${firstName} ${lastName}` },
      { label: "Email", after: email },
      ...(student && relationship
        ? [
            { label: "Pupil", after: pupilLabel(student) },
            { label: "Relationship", after: sentenceCase(relationship) },
          ]
        : []),
    ],
    notes: [
      `${email} will be emailed about their account.`,
      "If this email already has a KDLMS account, that account is added and keeps its own name.",
    ],
    confirmLabel: "Confirm",
    save: async () => {
      const { guardian, temporaryPassword, outcome } = await createGuardian({
        firstName,
        lastName,
        email,
        wards: student && relationship ? [{ studentId: student.id, relationship }] : undefined,
      });
      const linked = student ? ` and linked to ${student.fullName}` : "";
      return {
        message:
          outcome === "CREATED"
            ? `${firstName} ${lastName} was added${linked}.`
            : `The KDLMS account that already uses this email was added${linked}.`,
        forModel: `guardian_id: ${guardian.id}`,
        credentials: temporaryPassword ? { email: guardian.email, temporaryPassword } : undefined,
      };
    },
  };
}

async function proposeLink(args: Args): Promise<Proposal> {
  const guardianId = requiredId(args, "guardian_id");
  const studentId = requiredId(args, "student_id");
  const relationship = required(
    optionalChoice(args, "relationship", RELATIONSHIPS),
    "relationship",
  );
  // Not getGuardian: it hides a guardian with no pupil in a branch admin's branch, whom they may link.
  const [guardians, student, linked] = await Promise.all([
    findGuardians(requiredText(args, "guardian_name")),
    getStudent(studentId),
    listStudentGuardians(studentId),
  ]);
  const guardian = guardians.find(({ id }) => id === guardianId);
  if (!guardian) {
    throw new ToolError("No guardian has that id and name. Use find_guardian again.");
  }
  if (linked.some((existing) => existing.guardianId === guardianId)) {
    throw new ToolError(`${guardian.fullName} is already linked to ${student.fullName}.`);
  }
  return {
    title: "Link guardian",
    rows: [
      { label: "Guardian", after: `${guardian.fullName} (${maskEmail(guardian.email)})` },
      { label: "Pupil", after: pupilLabel(student) },
      { label: "Relationship", after: sentenceCase(relationship) },
    ],
    notes: ["They will be able to see this pupil's records in KDLMS."],
    confirmLabel: "Confirm",
    save: async () => {
      await linkGuardianToStudent(guardianId, studentId, relationship);
      return { message: `${guardian.fullName} was linked to ${student.fullName}.` };
    },
  };
}
