import { apiFetch } from "@/api/client";

/**
 * Mirrors backend subscription.application.port.in.MyFeaturesView - the
 * caller's own school's gated feature flags, readable by every school-scoped
 * role including GUARDIAN (unlike `api/subscriptions.ts`'s summary, which is
 * SCHOOL_ADMIN/BRANCH_ADMIN/TEACHER only) so both portals' navs can hide an
 * unentitled feature.
 */
export interface MyFeaturesView {
  communication: boolean;
  timetable: boolean;
  lessonNotes: boolean;
  aiLessonNotes: boolean;
  takeHomeQuiz: boolean;
  billing: boolean;
  /** Phase 35A - live once the `learning` module (35E) ships. */
  onDemandLearning: boolean;
  /** Phase 35A - live once uploaded mp3/mp4 resources ship (35F). Layered on top of `onDemandLearning`. */
  learningMedia: boolean;
  /** Phase 35A - live once student credential provisioning ships (35B). */
  studentLogins: boolean;
  /** Creators Phase C5 - GUARDIAN only: follows a learner in an education creator's online classes. */
  onlineClasses: boolean;
  /** interaction-quiz.md §12 - the caller's own tenant may author interactive quiz question types. */
  interactiveQuestions: boolean;
  /** V161 - the caller's own school may author interactive video learning resources. */
  interactiveVideo: boolean;
  /** V168 (Phase 46) - the caller's own school has the staff roster and biometric clock-in. */
  staffAttendance: boolean;
  /** V170 (insights Phase I1) - the caller's own school has early-warning student insights. */
  studentInsights: boolean;
  /** V172 (insights Phase I5) - the caller's own school can AI-draft class-teacher remarks. */
  aiRemarks: boolean;
  /** V188 - the caller's own school has the AI Agent. Tutors read it from `api/creatorPlan.ts` instead. */
  aiAgent: boolean;
  /** V192 - the caller's own school can send newsletters to its guardians and staff. */
  newsletters: boolean;
}

export function getMyFeatures(): Promise<MyFeaturesView> {
  return apiFetch<MyFeaturesView>("/api/v1/me/features");
}
