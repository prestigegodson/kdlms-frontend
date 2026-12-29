import { apiFetch } from "@/api/client";

/** KDLMS's own mock exams, set up by system admins. */

/** Mirrors backend mockexam.domain.Topic. */
export const MAX_TOPIC_NAME = 80;

export type TopicStatus = "ACTIVE" | "RETIRED";

/** Mirrors backend ManageTopicsUseCase.TopicView. */
export interface Topic {
  id: string;
  name: string;
  status: TopicStatus;
}

/** Mirrors backend ManageTopicsUseCase.SubjectTopicsView. */
export interface SubjectTopics {
  subjectId: string;
  subjectName: string;
  /** Active and retired, by name. */
  topics: Topic[];
}

const MOCK_EXAMS = "/api/v1/admin/mock-exams";

export function listTopics(subjectId: string): Promise<SubjectTopics> {
  return apiFetch<SubjectTopics>(`${MOCK_EXAMS}/subjects/${subjectId}/topics`);
}

export function addTopic(subjectId: string, name: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/subjects/${subjectId}/topics`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function renameTopic(id: string, name: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/topics/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name }),
  });
}

export function retireTopic(id: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/topics/${id}/retire`, { method: "POST" });
}

export function reactivateTopic(id: string): Promise<Topic> {
  return apiFetch<Topic>(`${MOCK_EXAMS}/topics/${id}/reactivate`, { method: "POST" });
}
