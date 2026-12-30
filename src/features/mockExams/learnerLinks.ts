export type LearnerTab = "mocks" | "results" | "packages" | "subscriptions";

/** The learner's Mock exams page, on a tab. */
export function learnerMockExamsPath(tab: LearnerTab = "mocks"): string {
  return tab === "mocks" ? "/learner/mock-exams" : `/learner/mock-exams?tab=${tab}`;
}

export function mockAttemptPath(attemptId: string): string {
  return `/learner/mock-exams/attempts/${attemptId}`;
}
