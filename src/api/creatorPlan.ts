import { apiFetch } from "@/api/client";
import type { BillingCycle } from "@/api/packages";

/**
 * Mirrors backend subscription.application.port.in.CreatorPlanView - the calling creator's own
 * effective plan. `source` is `SUBSCRIPTION` for a subscription active today (including the
 * auto-assigned Free one), `FREE_FALLBACK` when none is active and the Free plan applies, or
 * `NONE` when not even a Free plan exists. Each `max*` limit is `null` for unlimited.
 */
export interface CreatorPlanView {
  source: "SUBSCRIPTION" | "FREE_FALLBACK" | "NONE";
  packageId: string | null;
  planName: string | null;
  free: boolean;
  billingCycle: BillingCycle | null;
  startDate: string | null;
  /** `null` for the open-ended Free plan. */
  endDate: string | null;
  maxClasses: number | null;
  maxStudentsPerClass: number | null;
  maxSessionMinutes: number | null;
  maxParticipantsPerSession: number | null;
  maxMonthlySessionHours: number | null;
  lessonNotes: boolean;
  aiLessonNotes: boolean;
  aiGenerationLimit: number;
  takeHomeQuiz: boolean;
  onDemandLearning: boolean;
  learningMedia: boolean;
  communication: boolean;
  guardianAccess: boolean;
  /** Authoring the interactive quiz question types - an add-on on top of `takeHomeQuiz`. */
  interactiveQuestions: boolean;
  /** A Paystack-paid plan renews itself from the saved card while this is on (Phase C8). */
  autoRenew: boolean;
  /** Set while a failed renewal is being retried - the plan stays active until this day. */
  graceUntil: string | null;
  /** The built-in LiveKit room ("Platform Video Conferencing"); without it every session needs a Meet/Zoom link. */
  platformVideo: boolean;
  /**
   * Whether free one-on-one video (MeetingMode DIRECT) is switched on for the platform - not a plan
   * entitlement, but read with the plan so the meeting pickers can hide it.
   */
  directVideo: boolean;
  /** Whether the tutor has the AI Agent, from the plan or an individual grant. */
  aiAgent: boolean;
}

export function getMyCreatorPlan(): Promise<CreatorPlanView> {
  return apiFetch<CreatorPlanView>("/api/v1/creator/plan");
}
