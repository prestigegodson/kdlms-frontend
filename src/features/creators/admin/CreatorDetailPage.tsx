import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ApiError } from "@/api/client";
import { type CreatorAdminView, deleteCreator, getCreator } from "@/api/creators";
import { activateSchool, suspendSchool } from "@/api/schools";
import { useAdminCan } from "@/auth/useAdminCan";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { CreatorReportCard } from "@/features/creators/admin/CreatorReportCard";
import {
  CREATOR_STATUS_LABEL,
  CREATOR_STATUS_VARIANT,
} from "@/features/creators/admin/creatorStatus";
import { ImpersonateDialog } from "@/features/schools/components/ImpersonateDialog";
import { FeatureGrantsCard, SubscriptionCard } from "@/features/schools/SchoolDetailPage";
import { formatInstant } from "@/utils/date";

type LoadState =
  | { kind: "loading" }
  | { kind: "loaded"; creator: CreatorAdminView }
  | { kind: "error"; message: string };

/**
 * System-admin view of one creator: profile, suspend/resume, subscription, impersonation, and
 * deletion. A creator's tenant id is a school id, so suspend/activate, the subscription card, and
 * impersonation all reuse the school endpoints unchanged; deletion is creator-specific.
 */
export function CreatorDetailPage() {
  const adminCan = useAdminCan();
  const { schoolId } = useParams<{ schoolId: string }>();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  const [impersonating, setImpersonating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const navigate = useNavigate();

  function fetchCreator() {
    if (!schoolId) return;
    getCreator(schoolId)
      .then((creator) => setState({ kind: "loaded", creator }))
      .catch((error: unknown) =>
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load tutor",
        }),
      );
  }

  useEffect(fetchCreator, [schoolId]);

  function load() {
    setState({ kind: "loading" });
    fetchCreator();
  }

  async function activate() {
    if (!schoolId) return;
    setActionError(null);
    try {
      await activateSchool(schoolId);
      load();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "That action failed");
    }
  }

  if (state.kind !== "loaded") {
    return (
      <div className="space-y-6">
        <PageHeader title="Tutor" backTo="/admin/tutors" />
        {state.kind === "loading" ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Loading…
          </div>
        ) : (
          <Alert variant="error">{state.message}</Alert>
        )}
      </div>
    );
  }

  const { creator } = state;

  return (
    <div className="space-y-6">
      <PageHeader
        title={creator.businessName}
        description={`${creator.firstName} ${creator.lastName}`}
        backTo="/admin/tutors"
        actions={
          <Badge variant={CREATOR_STATUS_VARIANT[creator.status]}>
            {CREATOR_STATUS_LABEL[creator.status]}
          </Badge>
        }
      />

      {actionError && <Alert variant="error">{actionError}</Alert>}

      <CreatorReportCard key={creator.schoolId} schoolId={creator.schoolId} />

      <Card>
        <h2 className="text-sm font-semibold text-slate-900">Profile</h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
          <dt className="text-slate-500">Login email</dt>
          <dd className="text-slate-900">
            {creator.email ?? "—"}{" "}
            {creator.emailVerified ? (
              <Badge variant="success">Verified</Badge>
            ) : (
              <Badge variant="warning">Unverified</Badge>
            )}
          </dd>
          <dt className="text-slate-500">Mobile</dt>
          <dd className="text-slate-900">{creator.mobile}</dd>
          <dt className="text-slate-500">Address</dt>
          <dd className="text-slate-900">{creator.contactAddress}</dd>
          <dt className="text-slate-500">Timezone</dt>
          <dd className="text-slate-900">{creator.timezone}</dd>
          <dt className="text-slate-500">Currency</dt>
          <dd className="text-slate-900">{creator.currency}</dd>
          <dt className="text-slate-500">Joined</dt>
          <dd className="text-slate-900">{formatInstant(creator.createdAt)}</dd>
          <dt className="text-slate-500">Bio</dt>
          <dd className="whitespace-pre-line text-slate-900">{creator.bio ?? "—"}</dd>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          {adminCan("SCHOOL_STATUS_CHANGE") && creator.status === "SUSPENDED" && (
            <Button variant="secondary" onClick={activate}>
              Resume
            </Button>
          )}
          {adminCan("SCHOOL_STATUS_CHANGE") && creator.status === "ACTIVE" && (
            <Button variant="secondary" onClick={() => setConfirmSuspend(true)}>
              Suspend
            </Button>
          )}
          {adminCan("USER_IMPERSONATE") &&
            creator.status === "ACTIVE" &&
            creator.userId &&
            creator.email && (
              <Button variant="secondary" onClick={() => setImpersonating(true)}>
                Impersonate
              </Button>
            )}
          {adminCan("TUTOR_DELETE") && creator.status !== "ARCHIVED" && (
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              Delete tutor
            </Button>
          )}
        </div>
      </Card>

      {adminCan("SCHOOL_SUBSCRIPTION_VIEW") && (
        <>
          <SubscriptionCard schoolId={creator.schoolId} audience="CREATOR" />
          <FeatureGrantsCard schoolId={creator.schoolId} audience="CREATOR" />
        </>
      )}

      {confirmSuspend && (
        <ConfirmDialog
          title="Suspend this tutor?"
          message={
            <>
              <strong>{creator.businessName}</strong> will lose access to the tutor portal until
              resumed. This does not affect their data.
            </>
          }
          confirmLabel="Suspend"
          onConfirm={async () => {
            await suspendSchool(creator.schoolId);
            setConfirmSuspend(false);
            load();
          }}
          onClose={() => setConfirmSuspend(false)}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete this tutor?"
          message={
            <>
              <strong>{creator.businessName}</strong> will be permanently deleted. Their login is
              removed, their name and contact details are erased, their classes are archived and
              upcoming sessions cancelled, and their plan stops renewing. Payment records are kept.
              This cannot be undone.
            </>
          }
          confirmLabel="Delete tutor"
          variant="danger"
          confirmationText={creator.email ?? creator.businessName}
          onConfirm={async () => {
            await deleteCreator(creator.schoolId);
            navigate("/admin/tutors");
          }}
          onClose={() => setConfirmDelete(false)}
        />
      )}

      {impersonating && creator.userId && creator.email && (
        <ImpersonateDialog
          schoolId={creator.schoolId}
          admin={{
            id: creator.userId,
            firstName: creator.firstName,
            lastName: creator.lastName,
            email: creator.email,
          }}
          portalLabel="tutor portal"
          onClose={() => setImpersonating(false)}
        />
      )}
    </div>
  );
}
