import {
  listOccurrences,
  listVirtualClasses,
  type Occurrence,
  type VirtualClass,
  type VirtualClassList,
} from "@/api/virtualClasses";
import { type Args, requiredId, ToolError } from "@/features/agent/toolArgs";
import { addDays, dateInZone, longDate } from "@/features/virtualclass/scheduleUtils";

/** The longest range the API reads at once, first and last day included. */
const MAX_RANGE_DAYS = 62;

/** Every session time is in the time zone of the tutor's profile, whatever the browser's is. */
export function zoneOf({ timezone }: Pick<VirtualClassList, "timezone">): string {
  if (!timezone) {
    throw new ToolError("No time zone is set. It is chosen on the Profile page.");
  }
  return timezone;
}

export const todayIn = (zone: string) => dateInZone(new Date(), zone);

/** Tells the model what "tomorrow" means. Its own instructions only give the date in UTC. */
export const zoneLine = (zone: string) =>
  `Time zone: ${zone}. Today there: ${longDate(todayIn(zone))} (${todayIn(zone)}).`;

/** "Monday 5 October 2026, 09:00, 60 minutes". */
export const sessionTime = (date: string, startTime: string, minutes: number) =>
  `${longDate(date)} ${date.slice(0, 4)}, ${startTime}, ${minutes} minutes`;

/** A class that can still be changed. */
export function openClass({ classes }: VirtualClassList, classId: string): VirtualClass {
  const found = classes.find((candidate) => candidate.id === classId);
  if (!found) {
    throw new ToolError("There is no class with that id. Use list_my_classes.");
  }
  if (found.status !== "ACTIVE") {
    throw new ToolError(`${found.name} is archived. Restore it on its page before changing it.`);
  }
  if (found.overLimit) {
    throw new ToolError(`${found.name} is beyond the plan's class limit, so it is read-only.`);
  }
  return found;
}

export async function classFor(args: Args): Promise<VirtualClass> {
  const classId = requiredId(args, "class_id");
  return openClass(await listVirtualClasses(), classId);
}

/** There is no request for one session, so this looks through as many days as the API allows. */
export async function upcomingSession(sessionId: string, zone: string): Promise<Occurrence> {
  const today = todayIn(zone);
  const { occurrences } = await listOccurrences(today, addDays(today, MAX_RANGE_DAYS - 1));
  const session = occurrences.find((candidate) => candidate.id === sessionId);
  if (!session) {
    throw new ToolError(`There is no session with that id in the next ${MAX_RANGE_DAYS} days.`);
  }
  if (!session.editable) {
    throw new ToolError("Only an upcoming session that hasn't been cancelled can be changed.");
  }
  return session;
}
