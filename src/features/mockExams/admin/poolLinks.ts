import type { MockExamCatalogExam } from "@/api/mockExams";

export type PoolTab = "questions" | "passages" | "mocks";

const POOL = "/admin/mock-exams";

/** The pool page showing one exam and subject, so an editor can return to the list it came from. */
export function poolLink(examId: string, subjectId: string, tab: PoolTab = "questions"): string {
  const params = new URLSearchParams({ exam: examId, subject: subjectId });
  if (tab !== "questions") params.set("tab", tab);
  return `${POOL}?${params}`;
}

export function newQuestionLink(examId: string, subjectId: string, passageId?: string): string {
  const params = new URLSearchParams({ exam: examId, subject: subjectId });
  if (passageId) params.set("passage", passageId);
  return `${POOL}/questions/new?${params}`;
}

/** The new question page, filled in from an existing question. */
export const duplicateQuestionLink = (id: string) =>
  `${POOL}/questions/new?${new URLSearchParams({ from: id })}`;

export function newPassageLink(examId: string, subjectId: string): string {
  return `${POOL}/passages/new?${new URLSearchParams({ exam: examId, subject: subjectId })}`;
}

export function newMockLink(examId: string, subjectId: string): string {
  return `${POOL}/mocks/new?${new URLSearchParams({ exam: examId, subject: subjectId })}`;
}

export const mockLink = (id: string) => `${POOL}/mocks/${id}`;
export const questionLink = (id: string) => `${POOL}/questions/${id}`;
export const passageLink = (id: string) => `${POOL}/passages/${id}`;

/** "JAMB (UTME) · Physics", or undefined once the exam no longer offers the subject. */
export function pairName(
  exams: MockExamCatalogExam[],
  examId: string,
  subjectId: string,
): string | undefined {
  const exam = exams.find(({ id }) => id === examId);
  const subject = exam?.subjects.find(({ id }) => id === subjectId);
  return exam && subject ? `${exam.name} · ${subject.name}` : undefined;
}
