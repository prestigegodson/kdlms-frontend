export type LearnerTab = "mocks" | "results" | "topics" | "packages" | "subscriptions";

/** The learner's Mock exams page, on a tab. */
export function learnerMockExamsPath(tab: LearnerTab = "mocks"): string {
  return tab === "mocks" ? "/learner/mock-exams" : `/learner/mock-exams?tab=${tab}`;
}

/** The My topics tab, on an exam and subject. */
export function myTopicsPath(examId: string, subjectId: string): string {
  return `${learnerMockExamsPath("topics")}&${new URLSearchParams({ exam: examId, subject: subjectId })}`;
}

export function failedQuestionsPath(topicId: string, examId: string, subjectId: string): string {
  return `/learner/mock-exams/topics/${topicId}?${new URLSearchParams({ exam: examId, subject: subjectId })}`;
}

/** A mock's page in the learner portal. */
export function learnerMockPath(mockId: string): string {
  return `/learner/mock-exams/${mockId}`;
}

export function mockAttemptPath(attemptId: string): string {
  return `/learner/mock-exams/attempts/${attemptId}`;
}
