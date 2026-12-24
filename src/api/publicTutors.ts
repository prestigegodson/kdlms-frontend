import { ApiError, apiFetch, apiUrl } from "@/api/client";
import type { PublicContactLink } from "@/api/creators";
import type { LearnerLevel, TeachingHours } from "@/api/teaching";
import type { Page } from "@/api/types";
import type { DayOfWeek } from "@/api/virtualClasses";

/** Mirrors backend creator.application.port.in.PublicTeachingView: approved subjects and exams only. */
export interface PublicTeaching {
  subjects: { name: string; levels: LearnerLevel[] }[];
  exams: { name: string; subjects: string[] }[];
  /** In the tutor's own timezone, by day then time. */
  availability: TeachingHours[];
  inPerson: boolean;
  /** ISO 3166 alpha-2; null, like the region and city, unless `inPerson`. */
  country: string | null;
  region: string | null;
  city: string | null;
}

/** Mirrors backend creator.application.port.in.PublicTutorProfileUseCase.PublicTutorProfileView. */
export interface PublicTutorProfile {
  handle: string;
  businessName: string;
  tutorName: string;
  bio: string | null;
  /** Changes whenever the logo does - the image URL's cache key; null when there's no logo. */
  logoVersion: string | null;
  bannerVersion: string | null;
  /** The tutor's own picture; null when there is none. */
  photoVersion: string | null;
  links: PublicContactLink[];
  joinRequestsEnabled: boolean;
  timezone: string;
  teaching: PublicTeaching;
}

/** Mirrors backend TutorDirectoryUseCase.TutorCardView. */
export interface TutorCardData {
  handle: string;
  businessName: string;
  tutorName: string;
  /** Shortened to a line or two. */
  bio: string | null;
  logoVersion: string | null;
  photoVersion: string | null;
  timezone: string;
  teaching: PublicTeaching;
}

/** Every filter is optional. `time` ("HH:mm") needs a `day`; both are in the visitor's `timezone`. */
export interface TutorSearch {
  q?: string;
  subjectId?: string;
  level?: LearnerLevel;
  examId?: string;
  day?: DayOfWeek;
  time?: string;
  timezone: string;
  inPerson?: boolean;
  country?: string;
  /** The start of a city or state/region name. */
  place?: string;
}

/** Mirrors backend PublicTutorProfileController.JoinRequestRequest. */
export interface JoinRequestInput {
  name: string;
  email: string;
  phone: string | null;
  message: string | null;
  /** The honeypot - a field people never see, so only a bot fills it in. */
  website: string;
  /** The Turnstile widget's token - required only while the backend serves a `captchaSiteKey`. */
  captchaToken: string | null;
}

const BASE = "/api/v1/public/tutors";

/** Tutors who chose to be listed, 12 a page, in an order that changes daily. */
export function searchTutors(search: TutorSearch, page: number): Promise<Page<TutorCardData>> {
  const params = new URLSearchParams({ page: String(page) });
  if (search.q) params.set("q", search.q);
  if (search.subjectId) params.set("subjectId", search.subjectId);
  if (search.level) params.set("level", search.level);
  if (search.examId) params.set("examId", search.examId);
  if (search.day) {
    params.set("day", String(search.day));
    params.set("tz", search.timezone);
    if (search.time) params.set("time", search.time);
  }
  if (search.inPerson) params.set("inPerson", "true");
  if (search.country) params.set("country", search.country);
  if (search.place) params.set("place", search.place);
  return apiFetch<Page<TutorCardData>>(`${BASE}?${params}`, { authenticated: false });
}

/** A tutor's published page, or `null` when there is none (unpublished and unknown look the same). */
export async function getPublicTutor(handle: string): Promise<PublicTutorProfile | null> {
  try {
    return await apiFetch<PublicTutorProfile>(`${BASE}/${encodeURIComponent(handle)}`, {
      authenticated: false,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/** An absolute `<img src>` for the page's logo, banner or tutor photo - public, so no blob fetch is needed. */
export function publicTutorImageUrl(
  handle: string,
  kind: "logo" | "banner" | "photo",
  version: string,
): string {
  return apiUrl(`${BASE}/${encodeURIComponent(handle)}/${kind}?v=${encodeURIComponent(version)}`);
}

export function submitJoinRequest(handle: string, input: JoinRequestInput): Promise<void> {
  return apiFetch<void>(`${BASE}/${encodeURIComponent(handle)}/join-requests`, {
    method: "POST",
    authenticated: false,
    body: JSON.stringify(input),
  });
}
