import { MapPin } from "lucide-react";
import { Link } from "react-router";
import { publicTutorImageUrl, type TutorCardData } from "@/api/publicTutors";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { areaLine, levelNames } from "@/features/creators/teachingDisplay";
import { initialsOfFullName } from "@/utils/initials";

const MAX_ITEMS = 3;

function imageUrl(tutor: TutorCardData): string | null {
  if (tutor.photoVersion) return publicTutorImageUrl(tutor.handle, "photo", tutor.photoVersion);
  if (tutor.logoVersion) return publicTutorImageUrl(tutor.handle, "logo", tutor.logoVersion);
  return null;
}

/** One tutor in the directory; the whole card opens their page. */
export function TutorCard({ tutor }: { tutor: TutorCardData }) {
  const { teaching } = tutor;
  return (
    <Card className="relative flex h-full flex-col hover:border-brand-200">
      <div className="flex items-center">
        <Avatar initials={initialsOfFullName(tutor.businessName)} url={imageUrl(tutor)} size="lg" />
        <div className="ml-3 min-w-0">
          <h2 className="break-words font-display text-base font-medium text-slate-900">
            <Link
              to={`/tutors/${tutor.handle}`}
              className="after:absolute after:left-0 after:top-0 after:h-full after:w-full after:rounded-card"
            >
              {tutor.businessName}
            </Link>
          </h2>
          <p className="break-words text-sm text-slate-500">with {tutor.tutorName}</p>
        </div>
      </div>
      {tutor.bio && <p className="mt-3 break-words text-sm text-slate-700">{tutor.bio}</p>}
      <ItemList
        label="Subjects"
        items={teaching.subjects.map(({ name, levels }) => ({ name, detail: levelNames(levels) }))}
      />
      <ItemList
        label="Exams"
        items={teaching.exams.map(({ name, subjects }) => ({ name, detail: subjects.join(", ") }))}
      />
      {teaching.inPerson && (
        <p className="mt-3 flex text-sm text-slate-700">
          <MapPin className="mr-1.5 mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="min-w-0 break-words">In person: {areaLine(teaching)}</span>
        </p>
      )}
    </Card>
  );
}

function ItemList({ label, items }: { label: string; items: { name: string; detail: string }[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-3 text-sm">
      <h3 className="text-xs font-medium text-slate-500">{label}</h3>
      <ul className="mt-1 space-y-0.5">
        {items.slice(0, MAX_ITEMS).map((item) => (
          <li key={item.name} className="break-words">
            <span className="font-medium text-slate-900">{item.name}</span>{" "}
            <span className="text-slate-500">{item.detail}</span>
          </li>
        ))}
        {items.length > MAX_ITEMS && (
          <li className="text-slate-500">+{items.length - MAX_ITEMS} more</li>
        )}
      </ul>
    </div>
  );
}
