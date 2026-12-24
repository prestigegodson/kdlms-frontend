import { Plus, Trash2 } from "lucide-react";
import { MAX_HOURS, type TeachingHours } from "@/api/teaching";
import type { DayOfWeek } from "@/api/virtualClasses";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { type HoursDraft, newHoursKey, toTeachingHours } from "@/features/creators/teachingHours";
import { DAYS, formatMinutes } from "@/features/virtualclass/scheduleUtils";

const MIDNIGHT = 24 * 60;

interface AvailabilityEditorProps {
  hours: HoursDraft[];
  onChange: (hours: HoursDraft[]) => void;
}

/** A tutor's weekly one-on-one hours, one row per day with any number of from/to times. */
export function AvailabilityEditor({ hours, onChange }: AvailabilityEditorProps) {
  function update(key: string, patch: Partial<HoursDraft>) {
    onChange(hours.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)));
  }

  function add(dayOfWeek: DayOfWeek) {
    const sameDay = hours
      .filter((entry) => entry.dayOfWeek === dayOfWeek)
      .map(toTeachingHours)
      .filter((entry): entry is TeachingHours => entry !== null);
    let start = 9 * 60;
    let end = 17 * 60;
    if (sameDay.length > 0) {
      start = Math.min(Math.max(...sameDay.map((entry) => entry.endMinute)), 23 * 60);
      end = start + 60;
    }
    onChange([
      ...hours,
      {
        key: newHoursKey(),
        dayOfWeek,
        start: formatMinutes(start),
        end: formatMinutes(end % MIDNIGHT),
      },
    ]);
  }

  return (
    <div className="divide-y divide-slate-100">
      {DAYS.map((day) => {
        const dayHours = hours.filter((entry) => entry.dayOfWeek === day.value);
        return (
          <div key={day.value} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
            <div className="w-28 shrink-0 text-sm font-medium text-slate-900 sm:pt-2">
              {day.label}
            </div>
            <div className="flex flex-1 flex-col gap-2">
              {dayHours.map((entry, index) => (
                <div key={entry.key} className="flex items-center gap-2">
                  <Input
                    type="time"
                    aria-label={`${day.label} from, row ${index + 1}`}
                    className="min-w-0 sm:w-32"
                    value={entry.start}
                    onChange={(event) => update(entry.key, { start: event.target.value })}
                  />
                  <span className="text-sm text-slate-500">to</span>
                  <Input
                    type="time"
                    aria-label={`${day.label} to, row ${index + 1}`}
                    className="min-w-0 sm:w-32"
                    value={entry.end}
                    onChange={(event) => update(entry.key, { end: event.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${day.label} hours, row ${index + 1}`}
                    onClick={() => onChange(hours.filter((other) => other.key !== entry.key))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Add ${day.label} hours`}
                  disabled={hours.length >= MAX_HOURS}
                  onClick={() => add(day.value)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add hours
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
