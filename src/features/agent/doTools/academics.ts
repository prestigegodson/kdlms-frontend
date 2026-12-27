import {
  assignClassTeacher,
  assignSubjectTeacher,
  createClass,
  getClass,
  listSubjectTeachers,
} from "@/api/classes";
import { createSubject, listSubjects } from "@/api/subjects";
import { createTeacher } from "@/api/users";
import { can } from "@/auth/permissions";
import {
  activeLevels,
  branchFor,
  type DoContext,
  teacherOf,
} from "@/features/agent/doTools/records";
import type { AgentTool, Proposal } from "@/features/agent/runAgent";
import {
  type Args,
  everyPage,
  flag,
  optionalFlag,
  optionalTerms,
  optionalText,
  PAGE_SIZE,
  requiredEmail,
  requiredId,
  requiredText,
  schema,
  sentenceList,
  terms,
  text,
  ToolError,
} from "@/features/agent/toolArgs";

const CLASSROOM_ID = text("From list_classes_and_terms");
const TEACHER_ID = text("From find_teacher");

export function academicTools({ role, scope }: DoContext): AgentTool[] {
  if (!can.manageAcademics(role, scope)) {
    return [];
  }
  return [
    {
      name: "create_subject",
      description: "Propose a new subject for one class.",
      parameters: schema(
        {
          class_id: text("From list_classes_and_terms"),
          name: text("Subject name"),
          code: text("Short code"),
          term_numbers: terms("Terms it is taught in. Defaults to all three"),
          selective: flag("True when only registered pupils take it. Defaults to false"),
          graded: flag("False when it is never assessed. Defaults to true"),
        },
        ["class_id", "name"],
      ),
      propose: proposeSubject,
    },
    {
      name: "create_classroom",
      description: "Propose a new classroom, such as Primary 1B, in a class.",
      parameters: schema(
        {
          class_id: text("From list_classes_and_terms"),
          name: text("Classroom name"),
          branch_id: text("Needed only when the school has several branches"),
        },
        ["class_id", "name"],
      ),
      propose: (args) => proposeClassroom(role, args),
    },
    ...(can.manageTeachers(role)
      ? [
          {
            name: "add_teacher",
            description:
              "Propose a new teacher account. Use find_teacher first to check they are not already added.",
            parameters: schema(
              {
                first_name: text("First name"),
                last_name: text("Last name"),
                email: text("Their email, which they sign in with"),
                phone: text("Phone number"),
                branch_id: text("Needed only when the school has several branches"),
              },
              ["first_name", "last_name", "email"],
            ),
            propose: (args: Args) => proposeTeacher(role, args),
          },
        ]
      : []),
    {
      name: "assign_class_teacher",
      description: "Propose making a teacher the class teacher of a classroom.",
      parameters: schema({ classroom_id: CLASSROOM_ID, teacher_id: TEACHER_ID }, [
        "classroom_id",
        "teacher_id",
      ]),
      propose: (args) => proposeClassTeacher(role, args),
    },
    {
      name: "assign_subject_teacher",
      description: "Propose the teacher of one subject in a classroom.",
      parameters: schema(
        {
          classroom_id: CLASSROOM_ID,
          subject_id: text("From list_subjects"),
          teacher_id: TEACHER_ID,
        },
        ["classroom_id", "subject_id", "teacher_id"],
      ),
      propose: (args) => proposeSubjectTeacher(role, args),
    },
  ];
}

const subjectsOf = (levelId: string) => everyPage((page) => listSubjects(levelId, page, PAGE_SIZE));

async function proposeSubject(args: Args): Promise<Proposal> {
  const name = requiredText(args, "name", 100);
  const code = optionalText(args, "code", 20);
  const termNumbers = optionalTerms(args, "term_numbers") ?? [1, 2, 3];
  const selective = optionalFlag(args, "selective") ?? false;
  const graded = optionalFlag(args, "graded") ?? true;
  const [level] = await activeLevels([requiredId(args, "class_id")]);
  const existing = await subjectsOf(level.id);
  if (existing.some((subject) => subject.name.toLowerCase() === name.toLowerCase())) {
    throw new ToolError(`${level.displayName} already has a subject called ${name}.`);
  }
  return {
    title: "Add subject",
    rows: [
      { label: "Name", after: name },
      ...(code ? [{ label: "Code", after: code }] : []),
      { label: "Class", after: level.displayName },
      { label: "Terms", after: sentenceList(termNumbers) },
      { label: "Taken by", after: selective ? "Registered pupils only" : "Every pupil" },
      { label: "Assessed", after: graded ? "Yes" : "No" },
    ],
    notes: [],
    confirmLabel: "Confirm",
    save: async () => {
      const subject = await createSubject({
        levelId: level.id,
        name,
        code,
        termNumbers,
        selective,
        graded,
      });
      return {
        message: `${subject.name} was added to ${level.displayName}.`,
        forModel: `subject_id: ${subject.id}`,
      };
    },
  };
}

async function proposeClassroom(role: DoContext["role"], args: Args): Promise<Proposal> {
  const name = requiredText(args, "name", 100);
  const [[level], branch] = await Promise.all([
    activeLevels([requiredId(args, "class_id")]),
    branchFor(role, args),
  ]);
  return {
    title: "Add classroom",
    rows: [
      { label: "Name", after: name },
      { label: "Class", after: level.displayName },
      ...(branch ? [{ label: "Branch", after: branch.name }] : []),
    ],
    notes: [],
    confirmLabel: "Confirm",
    save: async () => {
      const classroom = await createClass({ branchId: branch?.id, levelId: level.id, name });
      return {
        message: `${classroom.name} was added.`,
        forModel: `classroom_id: ${classroom.id}`,
      };
    },
  };
}

async function proposeTeacher(role: DoContext["role"], args: Args): Promise<Proposal> {
  const firstName = requiredText(args, "first_name", 100);
  const lastName = requiredText(args, "last_name", 100);
  const email = requiredEmail(args, "email");
  const phone = optionalText(args, "phone", 30);
  const branch = await branchFor(role, args);
  return {
    title: "Add teacher",
    rows: [
      { label: "Name", after: `${firstName} ${lastName}` },
      { label: "Email", after: email },
      ...(phone ? [{ label: "Phone", after: phone }] : []),
      ...(branch ? [{ label: "Branch", after: branch.name }] : []),
    ],
    notes: [`${email} will be emailed their sign-in details.`],
    confirmLabel: "Confirm",
    save: async () => {
      const { user, temporaryPassword } = await createTeacher({
        firstName,
        lastName,
        email,
        phone,
        branchId: branch?.id,
      });
      return {
        message: `${firstName} ${lastName} was added as a teacher.`,
        forModel: `teacher_id: ${user.id}`,
        credentials: { email, temporaryPassword },
      };
    },
  };
}

async function proposeClassTeacher(role: DoContext["role"], args: Args): Promise<Proposal> {
  const teacherId = requiredId(args, "teacher_id");
  const classroom = await getClass(requiredId(args, "classroom_id"));
  const teacher = await teacherOf(role, classroom.branchId, teacherId);
  if (classroom.classTeacherId === teacher.id) {
    throw new ToolError(`${teacher.name} is already the class teacher of ${classroom.name}.`);
  }
  return {
    title: "Assign class teacher",
    rows: [
      { label: "Classroom", after: classroom.name },
      {
        label: "Class teacher",
        before: classroom.classTeacherName ?? "None",
        after: teacher.name,
      },
    ],
    notes: [],
    confirmLabel: "Confirm",
    save: async () => {
      await assignClassTeacher(classroom.id, teacher.id);
      return { message: `${teacher.name} is now the class teacher of ${classroom.name}.` };
    },
  };
}

async function proposeSubjectTeacher(role: DoContext["role"], args: Args): Promise<Proposal> {
  const teacherId = requiredId(args, "teacher_id");
  const subjectId = requiredId(args, "subject_id");
  const classroom = await getClass(requiredId(args, "classroom_id"));
  const [teacher, subjects, assigned] = await Promise.all([
    teacherOf(role, classroom.branchId, teacherId),
    subjectsOf(classroom.levelId),
    listSubjectTeachers(classroom.id),
  ]);
  const subject = subjects.find((candidate) => candidate.id === subjectId);
  if (!subject) {
    throw new ToolError(`That subject is not taught in ${classroom.name}.`);
  }
  const current = assigned.find((candidate) => candidate.subjectId === subjectId);
  if (current?.teacherId === teacher.id) {
    throw new ToolError(`${teacher.name} already teaches ${subject.name} in ${classroom.name}.`);
  }
  return {
    title: "Assign subject teacher",
    rows: [
      { label: "Classroom", after: classroom.name },
      { label: "Subject", after: subject.name },
      { label: "Teacher", before: current?.teacherName ?? "None", after: teacher.name },
    ],
    notes: [],
    confirmLabel: "Confirm",
    save: async () => {
      await assignSubjectTeacher(classroom.id, subject.id, teacher.id);
      return { message: `${teacher.name} now teaches ${subject.name} in ${classroom.name}.` };
    },
  };
}
