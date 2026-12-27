import { type BranchView, listBranches } from "@/api/branches";
import { listClasses, type SchoolClassView } from "@/api/classes";
import type { CreatorPlanView } from "@/api/creatorPlan";
import { type LevelView, listLevels } from "@/api/levels";
import { type AcademicSessionView, listSessions, listTerms, type TermView } from "@/api/sessions";
import type { StudentView } from "@/api/students";
import type { Role } from "@/api/types";
import { listTeachers } from "@/api/users";
import { can, type TeacherScope } from "@/auth/permissions";
import { type Args, everyPage, optionalId, PAGE_SIZE, ToolError } from "@/features/agent/toolArgs";
import type { OpenPath } from "@/features/agent/useOpenPath";

/** Who is asking, for deciding which tools they get. */
export interface DoContext {
  role: Role;
  scope: TeacherScope | null;
  billing: boolean;
  communication: boolean;
  /** A tutor's plan. Null for school staff. */
  plan: CreatorPlanView | null;
  openPath: OpenPath;
}

const RECENT_SESSIONS = 3;

export const pupilLabel = (student: Pick<StudentView, "fullName" | "admissionNumber">) =>
  `${student.fullName} (${student.admissionNumber})`;

export async function activeBranches(): Promise<BranchView[]> {
  const branches = await everyPage((page) => listBranches(page, PAGE_SIZE));
  return branches.filter((branch) => branch.status === "ACTIVE");
}

/** A school admin's chosen branch, or their only one. Undefined for anyone the server already limits to one. */
export async function branchFor(role: Role, args: Args): Promise<BranchView | undefined> {
  if (!can.selectBranch(role)) {
    return undefined;
  }
  const branches = await activeBranches();
  const id = optionalId(args, "branch_id");
  if (!id && branches.length === 1) {
    return branches[0];
  }
  const branch = branches.find((candidate) => candidate.id === id);
  if (!branch) {
    throw new ToolError(
      `branch_id is needed. Ask the user which branch: ${branches
        .map(({ name, id: branchId }) => `${name} (${branchId})`)
        .join(", ")}.`,
    );
  }
  return branch;
}

export async function activeLevels(levelIds: string[]): Promise<LevelView[]> {
  const levels = await listLevels();
  return levelIds.map((id) => {
    const level = levels.find((candidate) => candidate.id === id && candidate.status === "ACTIVE");
    if (!level) {
      throw new ToolError(`There is no active class with id ${id}.`);
    }
    return level;
  });
}

export function allClassrooms(): Promise<SchoolClassView[]> {
  return everyPage((page) => listClasses(undefined, undefined, page, PAGE_SIZE));
}

/** The current session and the newest others, which is all a change is ever about. */
export async function recentSessions(): Promise<
  { session: AcademicSessionView; terms: TermView[] }[]
> {
  const { content } = await listSessions();
  const recent = content.filter((session, index) => session.current || index < RECENT_SESSIONS);
  return Promise.all(
    recent.map(async (session) => ({ session, terms: await listTerms(session.id) })),
  );
}

export async function sessionFor(args: Args): Promise<AcademicSessionView> {
  const id = optionalId(args, "session_id");
  const { content } = await listSessions();
  const session = content.find((candidate) => (id ? candidate.id === id : candidate.current));
  if (!session) {
    throw new ToolError(
      id ? "There is no session with that id." : "No session is marked current. Ask which session.",
    );
  }
  return session;
}

export async function teacherOf(
  role: Role,
  branchId: string,
  teacherId: string,
): Promise<{ id: string; name: string }> {
  const teachers = await everyPage((page) =>
    listTeachers(can.selectBranch(role) ? branchId : undefined, page, PAGE_SIZE),
  );
  const teacher = teachers.find((candidate) => candidate.id === teacherId);
  if (!teacher) {
    throw new ToolError("There is no teacher with that id in this classroom's branch.");
  }
  return { id: teacher.id, name: `${teacher.firstName} ${teacher.lastName}` };
}
