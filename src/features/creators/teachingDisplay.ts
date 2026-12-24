import type { PublicTeaching } from "@/api/publicTutors";
import { LEARNER_LEVELS, type LearnerLevel, type TeachingHours } from "@/api/teaching";
import { DAYS, formatMinutes } from "@/features/virtualclass/scheduleUtils";
import { COUNTRIES } from "@/utils/countries";

/** "Primary, Adult", youngest first. */
export function levelNames(levels: LearnerLevel[]): string {
  return LEARNER_LEVELS.filter((level) => levels.includes(level.value))
    .map((level) => level.label)
    .join(", ");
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

/** "America/New_York" -> "America/New York". */
export function timezoneLabel(timezone: string): string {
  return timezone.replace(/_/g, " ");
}
