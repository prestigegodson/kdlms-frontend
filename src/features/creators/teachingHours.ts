import type { TeachingHours } from "@/api/teaching";
import type { DayOfWeek } from "@/api/virtualClasses";
import { DAYS, formatMinutes, toMinutes } from "@/features/virtualclass/scheduleUtils";

const MIDNIGHT = 24 * 60;
const TIME = /^\d{2}:\d{2}/;

/** One from/to row being edited. Times are "HH:mm"; an `end` of "00:00" is midnight that night. */
export interface HoursDraft {
  key: string;
  dayOfWeek: DayOfWeek;
  start: string;
  end: string;
}

let nextKey = 0;
export function newHoursKey(): string {
  nextKey += 1;
  return `hours-${nextKey}`;
}

export function toHoursDraft(hours: TeachingHours): HoursDraft {
  return {
    key: newHoursKey(),
    dayOfWeek: hours.dayOfWeek,
    start: formatMinutes(hours.startMinute),
    // A time input can't hold "24:00".
    end: formatMinutes(hours.endMinute % MIDNIGHT),
  };
}

/** Null while either time is missing. */
export function toTeachingHours(draft: HoursDraft): TeachingHours | null {
  if (!TIME.test(draft.start) || !TIME.test(draft.end)) return null;
  return {
    dayOfWeek: draft.dayOfWeek,
    startMinute: toMinutes(draft.start),
    endMinute: toMinutes(draft.end) || MIDNIGHT,
  };
}

/** The first problem with the hours, or null. The server stays the authority. */
export function hoursProblem(drafts: HoursDraft[]): string | null {
  const byDay = new Map<DayOfWeek, TeachingHours[]>();
  for (const draft of drafts) {
    const day = DAYS[draft.dayOfWeek - 1].label;
    const hours = toTeachingHours(draft);
    if (!hours) return `${day}: enter both a start and an end time.`;
    if (hours.startMinute >= hours.endMinute) return `${day}: hours must end after they start.`;
    const others = byDay.get(draft.dayOfWeek) ?? [];
    if (
      others.some(
        (other) => hours.startMinute < other.endMinute && other.startMinute < hours.endMinute,
      )
    ) {
      return `${day}: your one-on-one hours overlap.`;
    }
    byDay.set(draft.dayOfWeek, [...others, hours]);
  }
  return null;
}
