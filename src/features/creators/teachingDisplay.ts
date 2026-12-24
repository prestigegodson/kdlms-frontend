import type { PublicTeaching } from "@/api/publicTutors";
import { LEARNER_LEVELS, type LearnerLevel, type TeachingHours } from "@/api/teaching";
import type { DayOfWeek } from "@/api/virtualClasses";
import { DAYS, formatMinutes } from "@/features/virtualclass/scheduleUtils";
import { COUNTRIES } from "@/utils/countries";

/** "Primary, Adult", youngest first. */
export function levelNames(levels: LearnerLevel[]): string {
  return LEARNER_LEVELS.filter((level) => levels.includes(level.value))
    .map((level) => level.label)
    .join(", ");
}

/** "Primary to university" for levels in a row, "All levels", or each name when there are gaps. */
export function levelRange(levels: LearnerLevel[]): string {
  if (levels.length === LEARNER_LEVELS.length) return "All levels";
  const indexes = LEARNER_LEVELS.map((level, index) =>
    levels.includes(level.value) ? index : -1,
  ).filter((index) => index >= 0);
  const first = indexes[0];
  const last = indexes[indexes.length - 1];
  if (indexes.length < 2 || last - first >= indexes.length) return levelNames(levels);
  return `${LEARNER_LEVELS[first].label} to ${LEARNER_LEVELS[last].label.toLowerCase()}`;
}

export function countryName(code: string): string {
  return COUNTRIES.find((country) => country.code === code)?.name ?? code;
}

/** "Ikeja, Lagos, Nigeria", without the parts the tutor left out. */
export function areaLine({
  city,
  region,
  country,
}: Pick<PublicTeaching, "city" | "region" | "country">): string {
  return [city, region, country && countryName(country)].filter(Boolean).join(", ");
}

/** One row per day that has hours: "Monday", "09:00–12:00, 16:00–18:00". */
export function hoursByDay(availability: TeachingHours[]): { day: string; hours: string }[] {
  return DAYS.map((day) => ({
    day: day.label,
    hours: availability
      .filter((hours) => hours.dayOfWeek === day.value)
      .sort((a, b) => a.startMinute - b.startMinute)
      .map((hours) => `${formatMinutes(hours.startMinute)}–${formatMinutes(hours.endMinute)}`)
      .join(", "),
  })).filter((row) => row.hours !== "");
}

/** 1080 -> "6:00 pm". */
export function clockTime(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** "Usually 4:00 pm to 8:00 pm" when it's true of every day, or of `day` when one is given. */
export function usualHours(availability: TeachingHours[], day?: DayOfWeek): string {
  const byDay = new Map<DayOfWeek, string>();
  [...availability]
    .sort((a, b) => a.startMinute - b.startMinute)
    .forEach(({ dayOfWeek, startMinute, endMinute }) => {
      const range = `${clockTime(startMinute)} to ${clockTime(endMinute)}`;
      const earlier = byDay.get(dayOfWeek);
      byDay.set(dayOfWeek, earlier ? `${earlier}, ${range}` : range);
    });
  const distinct = Array.from(new Set(byDay.values()));
  if (distinct.length === 1) return `Usually ${distinct[0]}`;
  const onDay = day && byDay.get(day);
  return onDay ? `${DAYS[day - 1].label}: usually ${onDay}` : "Hours vary by day";
}

/** "America/New_York" -> "America/New York". */
export function timezoneLabel(timezone: string): string {
  return timezone.replace(/_/g, " ");
}
