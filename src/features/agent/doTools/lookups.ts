import { type BillView, getStudentBill, listFees } from "@/api/billing";
import { type GuardianView, listGuardians } from "@/api/guardians";
import { listLevels } from "@/api/levels";
import { listClassRoster, listMyClasses } from "@/api/me";
import { listStudents } from "@/api/students";
import { listSubjects } from "@/api/subjects";
import type { Page } from "@/api/types";
import { listTeachers } from "@/api/users";
import { can } from "@/auth/permissions";
import {
  activeBranches,
  allClassrooms,
  type DoContext,
  recentSessions,
} from "@/features/agent/doTools/records";
import type { AgentTool } from "@/features/agent/runAgent";
import {
  everyPage,
  line,
  list,
  maskEmail,
  matches,
  optionalText,
  PAGE_SIZE,
  requiredId,
  requiredText,
  schema,
  text,
  ToolError,
} from "@/features/agent/toolArgs";
import { applicabilityLabel } from "@/features/billing/components/FeePriceListTable";
import { formatMoney } from "@/utils/currency";

const SEARCH_LIMIT = 10;

/**
 * The API compares the search with each name field separately, so "Ada Obi" finds nobody. This asks
 * for one word and matches the others here, trying the next word only if the first matched too many
 * people to fetch at once.
 */
async function findPeople<T extends { id: string }>(
  search: string,
  load: (word: string) => Promise<Page<T>>,
  textOf: (person: T) => string,
): Promise<T[]> {
  if (search.length < 2) {
    throw new ToolError("search needs at least 2 characters.");
  }
  const words = search.split(/\s+/).sort((a, b) => b.length - a.length);
  const found = new Map<string, T>();
  for (const word of words.filter((candidate) => candidate.length > 1)) {
    const page = await load(word);
    page.content
      .filter((person) => matches(search, textOf(person)))
      .forEach((person) => found.set(person.id, person));
    if (page.totalPages <= 1) {
      break;
    }
  }
  return Array.from(found.values());
}

export function findGuardians(search: string): Promise<GuardianView[]> {
  return findPeople(
    search,
    (word) => listGuardians(word, 0, PAGE_SIZE),
    (guardian) => `${guardian.fullName} ${guardian.email}`,
  );
}

function people(lines: string[], none: string): string {
  const hidden = lines.length - SEARCH_LIMIT;
  return list(
    hidden > 0
      ? [...lines.slice(0, SEARCH_LIMIT), `${hidden} more match. Ask for a fuller name.`]
      : lines,
    none,
  );
}

/** Every result is built field by field. Never pass an API object through: many hold private details. */
export function lookupTools({ role, scope, billing }: DoContext): AgentTool[] {
  const tools: AgentTool[] = [];

  if (can.manageStudents(role)) {
    tools.push({
      name: "find_student",
      description:
        "Find pupils by name or admission number. Gives the student_id other tools need, up to 10 matches. If only one has exact_name, that is the pupil meant: do not ask which.",
      parameters: schema({ search: text("Name or admission number") }, ["search"]),
      run: async (args) => {
        const search = requiredText(args, "search");
        const students = await findPeople(
          search,
          (word) => listStudents({ q: word }, 0, PAGE_SIZE),
          (student) => `${student.fullName} ${student.admissionNumber}`,
        );
        return people(
          students.map((student) =>
            line({
              student_id: student.id,
              name: student.fullName,
              exact_name: student.fullName.toLowerCase() === search.toLowerCase() || undefined,
              admission_number: student.admissionNumber,
              class: student.currentLevelName,
              classroom: student.currentClassName,
              branch: student.branchName,
              status: student.status,
            }),
          ),
          "No pupil matches.",
        );
      },
    });
  }

  if (can.manageGuardians(role)) {
    tools.push({
      name: "find_guardian",
      description:
        "Find guardians (parents) and whether they have an account, by name, without a title such as Mrs, or by email. Gives the guardian_id, up to 10 matches.",
      parameters: schema({ search: text("Name or email") }, ["search"]),
      run: async (args) => {
        const guardians = await findGuardians(requiredText(args, "search"));
        return people(
          guardians.map((guardian) =>
            line({
              guardian_id: guardian.id,
              name: guardian.fullName,
              email: maskEmail(guardian.email),
              active: guardian.active,
            }),
          ),
          "No guardian matches.",
        );
      },
    });
  }

  if (can.manageAcademics(role, scope)) {
    tools.push(
      {
        name: "list_classes_and_terms",
        description:
          "List classes (such as Primary 1), their classrooms (such as Primary 1A), recent sessions with their terms, and branches, with the ids other tools need.",
        parameters: schema({ search: text("Only classrooms matching this name. Omit for all") }),
        run: async (args) => {
          const search = optionalText(args, "search");
          const [levels, classrooms, sessions, branches] = await Promise.all([
            listLevels(),
            allClassrooms(),
            recentSessions(),
            can.selectBranch(role) ? activeBranches() : [],
          ]);
          const levelName = (id: string) => levels.find((level) => level.id === id)?.displayName;
          const branchName = (id: string) => branches.find((branch) => branch.id === id)?.name;
          return list(
            [
              ...branches.map(({ id, name }) => line({ branch_id: id, branch: name })),
              ...sessions.flatMap(({ session, terms }) => [
                line({
                  session_id: session.id,
                  session: session.name,
                  current: session.current || undefined,
                }),
                ...terms.map((term) =>
                  line({
                    term_id: term.id,
                    term: term.name,
                    number: term.termNumber,
                    session: session.name,
                    starts: term.startDate,
                    ends: term.endDate,
                    current: term.current || undefined,
                  }),
                ),
              ]),
              ...levels
                .filter((level) => level.status === "ACTIVE")
                .map((level) => line({ class_id: level.id, class: level.displayName })),
              ...classrooms
                .filter(
                  (room) =>
                    room.status === "ACTIVE" && matches(search, room.name, levelName(room.levelId)),
                )
                .map((room) =>
                  line({
                    classroom_id: room.id,
                    classroom: room.name,
                    class: levelName(room.levelId),
                    branch: branchName(room.branchId),
                    class_teacher: room.classTeacherName,
                  }),
                ),
            ],
            "Nothing is set up yet.",
          );
        },
      },
      {
        name: "list_subjects",
        description: "List the subjects of one class, with their subject_id.",
        parameters: schema({ class_id: text("From list_classes_and_terms") }, ["class_id"]),
        run: async (args) => {
          const levelId = requiredId(args, "class_id");
          const subjects = await everyPage((page) => listSubjects(levelId, page, PAGE_SIZE));
          return list(
            subjects.map((subject) =>
              line({
                subject_id: subject.id,
                name: subject.name,
                code: subject.code,
                terms: subject.termNumbers.join(", "),
                status: subject.status,
              }),
            ),
            "This class has no subjects.",
          );
        },
      },
    );
  }

  if (can.viewTeachers(role, scope)) {
    tools.push({
      name: "find_teacher",
      description: "Find teachers by name, with their teacher_id. Omit search to list them all.",
      parameters: schema({ search: text("Name") }),
      run: async (args) => {
        const search = optionalText(args, "search");
        const [teachers, branches] = await Promise.all([
          everyPage((page) => listTeachers(undefined, page, PAGE_SIZE)),
          can.selectBranch(role) ? activeBranches() : [],
        ]);
        return list(
          teachers
            .filter((teacher) => matches(search, teacher.firstName, teacher.lastName))
            .map((teacher) =>
              line({
                teacher_id: teacher.id,
                name: `${teacher.firstName} ${teacher.lastName}`,
                branch: branches.find((branch) => branch.id === teacher.branchId)?.name,
              }),
            ),
          "No teacher matches.",
        );
      },
    });
  }

  if (can.viewBilling(role, billing)) {
    tools.push(
      {
        name: "list_fees",
        description: "List the school's fee items, with their fee_id. Amounts are not included.",
        parameters: schema({}),
        run: async () =>
          list(
            (await listFees()).map((fee) =>
              line({
                fee_id: fee.id,
                name: fee.name,
                type: fee.compulsory ? "Compulsory" : "Optional",
                applies: applicabilityLabel(fee),
                classes: fee.levels.map((level) => level.levelName).join(", "),
                kind: fee.kind === "TRANSPORT" ? "School bus" : undefined,
                price_varies_by_term: fee.priceVariesByTerm || undefined,
                active: fee.active,
              }),
            ),
            "The school has no fee items.",
          ),
      },
      {
        name: "view_bill",
        description: "Read one pupil's bill for one term: each fee, the total and what is owed.",
        parameters: schema(
          { student_id: text("From find_student"), term_id: text("From list_classes_and_terms") },
          ["student_id", "term_id"],
        ),
        run: async (args) =>
          billText(
            await getStudentBill(requiredId(args, "student_id"), requiredId(args, "term_id")),
          ),
      },
    );
  }

  if (role === "TEACHER") {
    tools.push(
      {
        name: "my_classes",
        description: "List the classrooms this teacher teaches, with their classroom_id.",
        parameters: schema({}),
        run: async () =>
          list(
            (await listMyClasses()).map((room) =>
              line({
                classroom_id: room.classId,
                classroom: room.className,
                class: room.levelName,
                class_teacher: room.isClassTeacher,
              }),
            ),
            "This teacher has no classrooms.",
          ),
      },
      {
        name: "find_in_my_classes",
        description:
          "List the pupils in one of this teacher's classrooms, with their student_id. Search by name to narrow it. To find a pupil, search every classroom from my_classes before saying there is no match.",
        parameters: schema(
          { classroom_id: text("From my_classes"), search: text("Name. Omit for everyone") },
          ["classroom_id"],
        ),
        run: async (args) => {
          const search = optionalText(args, "search");
          const roster = await listClassRoster(requiredId(args, "classroom_id"));
          return list(
            roster
              .filter((student) => matches(search, student.fullName, student.admissionNumber))
              .map((student) =>
                line({
                  student_id: student.studentId,
                  name: student.fullName,
                  admission_number: student.admissionNumber,
                }),
              ),
            "No pupil matches.",
          );
        },
      },
    );
  }

  return tools;
}

/** A bill for the model, without the school's bank details. */
export function billText(bill: BillView): string {
  const money = (amount: number) => formatMoney(amount, bill.currency);
  return [
    line({
      pupil: bill.studentName,
      class: bill.levelName,
      term: bill.termName,
      session: bill.sessionName,
    }),
    ...bill.chargedLines.map((charge) =>
      line({ charge: charge.feeName, amount: money(charge.amount) }),
    ),
    line({
      total: money(bill.total),
      received: money(bill.amountReceived),
      credit_applied: money(bill.creditApplied),
      owed_from_earlier_terms: money(bill.outstandingTotal),
      total_due: money(bill.totalDue),
    }),
  ].join("\n");
}
