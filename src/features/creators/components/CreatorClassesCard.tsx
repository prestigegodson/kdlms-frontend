import { CalendarDays } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { getErrorMessage } from "@/api/client";
import { type VirtualClass, listVirtualClasses } from "@/api/virtualClasses";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { scheduleSummary } from "@/features/virtualclass/scheduleUtils";

const CLASSES_PATH = "/tutor/classes";
const MAX_SHOWN = 5;

/** The tutor dashboard's "Your classes": the first few active classes, each linking to its page. */
export function CreatorClassesCard() {
  const [classes, setClasses] = useState<VirtualClass[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listVirtualClasses()
      .then((list) => {
        setClasses(list.classes.filter((c) => c.status === "ACTIVE"));
        setError(null);
      })
      .catch((err: unknown) => setError(getErrorMessage(err, "We couldn't load your classes.")));
  }, []);

  useEffect(load, [load]);

  if (classes?.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="Your classes"
        description="Create virtual classes, give each a weekly schedule, and manage their sessions."
        action={
          <Link
            className="text-sm font-medium text-brand-500 hover:text-brand-600"
            to={CLASSES_PATH}
          >
            Go to Classes
          </Link>
        }
      />
    );
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="font-display text-lg font-medium text-slate-900">Your classes</h2>
        <Link to={CLASSES_PATH} className="text-sm font-medium text-brand-500 hover:text-brand-600">
          View all
        </Link>
      </div>

      {error ? (
        <div className="mt-4">
          <ErrorState message={error} onRetry={load} />
        </div>
      ) : classes === null ? (
        <Skeleton className="mt-4 h-32" />
      ) : (
        <ul className="mt-4 space-y-3">
          {classes.slice(0, MAX_SHOWN).map((virtualClass) => (
            <li key={virtualClass.id}>
              <Link
                to={`${CLASSES_PATH}/${virtualClass.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50 sm:p-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{virtualClass.name}</p>
                  {virtualClass.subjectLabel && (
                    <p className="truncate text-xs text-slate-500">{virtualClass.subjectLabel}</p>
                  )}
                  <p className="text-sm text-slate-500">
                    {virtualClass.slots.length > 0
                      ? scheduleSummary(virtualClass.slots)
                      : "Not scheduled yet"}
                  </p>
                </div>
                {virtualClass.overLimit ? (
                  <Badge variant="warning">Over plan limit</Badge>
                ) : (
                  virtualClass.meetingUnavailable && (
                    <Badge variant="warning">Needs a meeting link</Badge>
                  )
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
