import { MapPin, Video } from "lucide-react";
import { Link } from "react-router";
import { publicTutorImageUrl, type TutorCardData } from "@/api/publicTutors";
import type { DayOfWeek } from "@/api/virtualClasses";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import {
  areaLine,
  levelRange,
  timezoneLabel,
  usualHours,
} from "@/features/creators/teachingDisplay";
import { DAYS } from "@/features/virtualclass/scheduleUtils";
import { initialsOfFullName } from "@/utils/initials";

const MAX_ITEMS = 3;

function imageUrl(tutor: TutorCardData): string | null {
  if (tutor.photoVersion) return publicTutorImageUrl(tutor.handle, "photo", tutor.photoVersion);
  if (tutor.logoVersion) return publicTutorImageUrl(tutor.handle, "logo", tutor.logoVersion);
  return null;
}

/** What the visitor searched for, to point out on each card. */
export interface CardSearch {
  subject?: string;
  exam?: string;
  day?: DayOfWeek;
  timezone: string;
}

function chosenFirst<T extends { chosen: boolean }>(items: T[]): T[] {
  return [...items.filter((item) => item.chosen), ...items.filter((item) => !item.chosen)];
}

/** One tutor in the directory; the whole card opens their page. */
export function TutorCard({ tutor, search }: { tutor: TutorCardData; search: CardSearch }) {
  const { teaching } = tutor;
  const teachesSubject = teaching.subjects.some(({ name }) => name === search.subject);
  const subjects = chosenFirst(
    teaching.subjects.map((subject) => ({ ...subject, chosen: subject.name === search.subject })),
  );
  const exams = chosenFirst(
    teaching.exams.map(({ name, subjects: examSubjects }) => ({
      name,
      // A tutor can match a subject only through an exam they prepare students for.
      chosen:
        name === search.exam ||
        (!teachesSubject && search.subject !== undefined && examSubjects.includes(search.subject)),
    })),
  );
  const WhereIcon = teaching.inPerson ? MapPin : Video;
  return (
    <Card className="relative flex h-full flex-col hover:border-brand-200">
      <div className="flex items-center">
        <Avatar
          initials={initialsOfFullName(tutor.businessName)}
          url={imageUrl(tutor)}
          size="lg"
          // A logo can be dark on transparent, so it keeps a white backing in dark mode.
          className={!tutor.photoVersion && tutor.logoVersion ? "theme-light bg-white" : ""}
        />
        <div className="ml-3.5 min-w-0">
          <h3 className="break-words font-display text-lg font-medium leading-6 text-slate-900">
            {tutor.businessName}
          </h3>
          <p className="mt-0.5 break-words text-sm text-slate-500">
            {tutor.tutorName !== tutor.businessName
              ? `with ${tutor.tutorName}`
              : teaching.inPerson
                ? "Online and in person"
                : "Online"}
          </p>
        </div>
      </div>
      {tutor.bio && (
        <p className="mt-3.5 line-clamp-2 break-words text-sm text-slate-700">{tutor.bio}</p>
      )}
      {subjects.length > 0 && (
        <ul aria-label="Subjects" className="mt-3.5 border-t border-slate-100 text-sm">
          {subjects.slice(0, MAX_ITEMS).map(({ name, levels, chosen }) => (
            <li key={name} className="flex justify-between border-b border-slate-100 py-2">
              <span
                className={`max-w-[60%] shrink-0 break-words font-medium ${chosen ? "text-brand-600" : "text-slate-900"}`}
              >
                {name}
              </span>
              <span className="ml-3 min-w-0 text-right text-slate-500">{levelRange(levels)}</span>
            </li>
          ))}
          {subjects.length > MAX_ITEMS && (
            <li className="pt-2 text-slate-500">+{subjects.length - MAX_ITEMS} more</li>
          )}
        </ul>
      )}
      {exams.length > 0 && (
        <ul aria-label="Exams" className="-mr-1.5 mt-1.5 flex flex-wrap text-xs font-medium">
          {exams.slice(0, MAX_ITEMS).map(({ name, chosen }) => (
            <li
              key={name}
              className={`mr-1.5 mt-1.5 max-w-full break-words rounded-full px-2.5 py-1 ${
                chosen ? "bg-brand-100 text-brand-800" : "bg-slate-100 text-slate-700"
              }`}
            >
              {name}
            </li>
          ))}
          {exams.length > MAX_ITEMS && (
            <li className="mt-1.5 py-1 text-slate-500">+{exams.length - MAX_ITEMS} more</li>
          )}
        </ul>
      )}
      <div className="mt-auto pt-4">
        {teaching.availability.length > 0 && <Week tutor={tutor} search={search} />}
        <p className="flex text-sm text-slate-700">
          <WhereIcon className="mr-2 mt-0.5 h-4 w-4 shrink-0 text-brand-400" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {teaching.inPerson ? `In person: ${areaLine(teaching)}` : "Online only"}
          </span>
        </p>
        <Link
          to={`/tutors/${tutor.handle}`}
          aria-label={`View profile for ${tutor.businessName}`}
          className="mt-4 flex h-11 items-center justify-center rounded-control border border-slate-300 bg-white text-sm font-medium text-slate-900 transition-colors after:absolute after:left-0 after:top-0 after:h-full after:w-full after:rounded-card hover:border-brand-200 hover:bg-brand-50 hover:text-brand-800"
        >
          View profile
        </Link>
      </div>
    </Card>
  );
}

/** The days a tutor is usually free, in the tutor's own timezone. */
function Week({ tutor, search }: { tutor: TutorCardData; search: CardSearch }) {
  const { availability } = tutor.teaching;
  const sameZone = tutor.timezone === search.timezone;
  // The visitor's Tuesday can be the tutor's Monday, so a day is only pointed out in a shared zone.
  const chosenDay = sameZone ? search.day : undefined;
  const free = DAYS.filter(({ value }) => availability.some((hours) => hours.dayOfWeek === value));
  return (
    <div className="mb-3">
      <div
        role="img"
        aria-label={`Usually available ${free.map(({ label }) => label).join(", ")}`}
        className="flex space-x-1"
      >
        {DAYS.map((day) => {
          const available = free.includes(day);
          return (
            <span
              key={day.value}
              className={`flex h-7 w-7 items-center justify-center rounded-control border text-xs font-medium ${
                available && day.value === chosenDay
                  ? "border-brand-500 bg-brand-500 text-white"
                  : available
                    ? "border-brand-100 bg-brand-100 text-brand-800"
                    : "border-slate-200 bg-white text-slate-500"
              }`}
            >
              {day.label[0]}
            </span>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-slate-500">
        {usualHours(availability, chosenDay)}
        {!sameZone && ` (${timezoneLabel(tutor.timezone)} time)`}
      </p>
    </div>
  );
}
