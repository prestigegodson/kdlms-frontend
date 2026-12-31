import { type FormEvent, useEffect, useState } from "react";
import { useParams } from "react-router";
import { ApiError } from "@/api/client";
import {
  type FeatureGrantView,
  type GrantableFeature,
  listFeatureGrants,
  removeFeatureGrant,
  saveFeatureGrant,
} from "@/api/featureGrants";
import {
  type BillingCycle,
  getPackage,
  listPackages,
  type PackageAudience,
  type PackageView,
} from "@/api/packages";
import {
  activateSchool,
  archiveSchool,
  getSchool,
  restoreSchool,
  type SchoolView,
  suspendSchool,
  updateSchool,
} from "@/api/schools";
import {
  assignSubscription,
  cancelSubscription,
  getCurrentSubscription,
  resumeSubscription,
  type SubscriptionView,
  suspendSubscription,
} from "@/api/subscriptions";
import {
  createSchoolAdmin,
  listSchoolAdmins,
  resetUserPassword,
  updateSchoolAdmin,
  type CreateUserResult,
  type SchoolUserView,
} from "@/api/users";
import { useAdminCan } from "@/auth/useAdminCan";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CredentialsReveal } from "@/components/ui/CredentialsReveal";
import { DateInput } from "@/components/ui/DateInput";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { ImpersonateDialog } from "@/features/schools/components/ImpersonateDialog";
import { formatDateRange, formatInstant, formatLongDate } from "@/utils/date";
import { cyclesOf } from "@/utils/planPricing";

type PendingAction = { kind: "suspend" } | { kind: "archive" } | { kind: "restore" };

type LoadState =
  { kind: "loading" } | { kind: "loaded"; school: SchoolView } | { kind: "error"; message: string };

const STATUS_VARIANT: Record<SchoolView["status"], "success" | "warning" | "danger"> = {
  ACTIVE: "success",
  SUSPENDED: "warning",
  ARCHIVED: "danger",
};

/** System-admin view of a single school: profile summary, lifecycle actions, and creating its first school admin. */
export function SchoolDetailPage() {
  const adminCan = useAdminCan();
  const { schoolId } = useParams<{ schoolId: string }>();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [adminsRefreshKey, setAdminsRefreshKey] = useState(0);
  const [editOpen, setEditOpen] = useState(false);

  function fetchSchool() {
    if (!schoolId) return;
    getSchool(schoolId)
      .then((school) => setState({ kind: "loaded", school }))
      .catch((error: unknown) =>
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load school",
        }),
      );
  }

  // Only fetches - no synchronous setState here, so a schoolId change re-fetches without
  // an extra render; load() below (used after a mutation) resets to "loading" explicitly.
  useEffect(fetchSchool, [schoolId]);

  function load() {
    setState({ kind: "loading" });
    fetchSchool();
  }

  async function runAction(action: (id: string) => Promise<void>) {
    if (!schoolId) return;
    setActionError(null);
    try {
      await action(schoolId);
      load();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "That action failed");
    }
  }

  // Confirmation dialogs call this directly so a failure surfaces inside the
  // dialog (via ConfirmDialog's own error handling) rather than closing it.
  async function confirmAndRun(action: (id: string) => Promise<void>) {
    if (!schoolId) return;
    await action(schoolId);
    setPending(null);
    load();
  }

  return (
    <div className="space-y-6">
      {state.kind === "loading" && (
        <>
          <PageHeader title="School" backTo="/admin/schools" />
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Loading…
          </div>
        </>
      )}
      {state.kind === "error" && (
        <>
          <PageHeader title="School" backTo="/admin/schools" />
          <Alert variant="error">{state.message}</Alert>
        </>
      )}

      {state.kind === "loaded" && (
        <>
          <PageHeader
            title={state.school.name}
            description={`Code: ${state.school.code}`}
            backTo="/admin/schools"
            actions={
              <Badge variant={STATUS_VARIANT[state.school.status]}>{state.school.status}</Badge>
            }
          />

          {actionError && <Alert variant="error">{actionError}</Alert>}

          <Card>
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Profile</h2>
              {adminCan("SCHOOL_MANAGE") && (
                <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
                  Edit
                </Button>
              )}
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
              <dt className="text-slate-500">Email</dt>
              <dd className="text-slate-900">{state.school.email ?? "—"}</dd>
              <dt className="text-slate-500">Phone</dt>
              <dd className="text-slate-900">{state.school.phone ?? "—"}</dd>
              <dt className="text-slate-500">Address</dt>
              <dd className="text-slate-900">{state.school.address ?? "—"}</dd>
              <dt className="text-slate-500">Login page</dt>
              <dd className="text-slate-900">
                {state.school.subdomain ? `${state.school.subdomain}.kdlms.com` : "—"}
              </dd>
              <dt className="text-slate-500">Freemium</dt>
              <dd className="text-slate-900">
                {state.school.freemium ? <Badge variant="success">Freemium</Badge> : "—"}
              </dd>
            </dl>
            {adminCan("SCHOOL_STATUS_CHANGE") && (
              <div className="mt-4 flex flex-wrap gap-2">
                {state.school.status === "SUSPENDED" && (
                  <Button variant="secondary" onClick={() => runAction(activateSchool)}>
                    Activate
                  </Button>
                )}
                {state.school.status === "ACTIVE" && (
                  <Button variant="secondary" onClick={() => setPending({ kind: "suspend" })}>
                    Suspend
                  </Button>
                )}
                {state.school.status !== "ARCHIVED" && (
                  <Button variant="danger" onClick={() => setPending({ kind: "archive" })}>
                    Archive
                  </Button>
                )}
                {state.school.status === "ARCHIVED" && (
                  <Button variant="secondary" onClick={() => setPending({ kind: "restore" })}>
                    Restore
                  </Button>
                )}
              </div>
            )}
          </Card>

          {editOpen && (
            <EditSchoolModal
              school={state.school}
              onClose={() => setEditOpen(false)}
              onSaved={() => {
                setEditOpen(false);
                load();
              }}
            />
          )}

          {pending?.kind === "suspend" && (
            <ConfirmDialog
              title="Suspend this school?"
              message={
                <>
                  <strong>{state.school.name}</strong> will lose access to the school portal until
                  it is reactivated. This does not affect its data.
                </>
              }
              confirmLabel="Suspend"
              onConfirm={() => confirmAndRun(suspendSchool)}
              onClose={() => setPending(null)}
            />
          )}
          {pending?.kind === "archive" && (
            <ConfirmDialog
              title="Archive this school?"
              message={
                <>
                  <strong>{state.school.name}</strong> will be archived, not deleted - its data is
                  kept, but the school portal becomes inaccessible. A system admin can restore it
                  later, which returns it to Suspended (it must then be reactivated separately).
                </>
              }
              confirmLabel="Archive"
              variant="danger"
              confirmationText={state.school.code}
              onConfirm={() => confirmAndRun(archiveSchool)}
              onClose={() => setPending(null)}
            />
          )}
          {pending?.kind === "restore" && (
            <ConfirmDialog
              title="Restore this school?"
              message={
                <>
                  <strong>{state.school.name}</strong> will be returned to Suspended. You'll need to
                  Activate it separately to restore full access.
                </>
              }
              confirmLabel="Restore"
              onConfirm={() => confirmAndRun(restoreSchool)}
              onClose={() => setPending(null)}
            />
          )}

          {adminCan("SCHOOL_SUBSCRIPTION_VIEW") && (
            <>
              <SubscriptionCard schoolId={state.school.id} />
              <FeatureGrantsCard schoolId={state.school.id} />
            </>
          )}

          {adminCan("SCHOOL_USER_VIEW") && (
            <SchoolAdminsCard schoolId={state.school.id} refreshKey={adminsRefreshKey} />
          )}

          {adminCan("SCHOOL_USER_MANAGE") && (
            <CreateSchoolAdminCard
              schoolId={state.school.id}
              onCreated={() => setAdminsRefreshKey((key) => key + 1)}
            />
          )}
        </>
      )}
    </div>
  );
}

interface EditSchoolModalProps {
  school: SchoolView;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Name/email/phone/address plus the SYSTEM_ADMIN-only subdomain and
 * freemium flag - a full replace like the backend PUT, so this always
 * resends every field (including the current subdomain/freemium unchanged)
 * rather than only the diff.
 */
function EditSchoolModal({ school, onClose, onSaved }: EditSchoolModalProps) {
  const [name, setName] = useState(school.name);
  const [email, setEmail] = useState(school.email ?? "");
  const [phone, setPhone] = useState(school.phone ?? "");
  const [address, setAddress] = useState(school.address ?? "");
  const [subdomain, setSubdomain] = useState(school.subdomain ?? "");
  const [freemium, setFreemium] = useState(school.freemium);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await updateSchool(school.id, {
        name,
        email: email || undefined,
        phone: phone || undefined,
        address: address || undefined,
        subdomain: subdomain || undefined,
        freemium,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save school");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Edit school">
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="School name" htmlFor="edit-school-name">
          <Input
            id="edit-school-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        <FormField label="Email" htmlFor="edit-school-email">
          <Input
            id="edit-school-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>
        <FormField label="Phone" htmlFor="edit-school-phone">
          <Input
            id="edit-school-phone"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </FormField>
        <FormField label="Address" htmlFor="edit-school-address">
          <Input
            id="edit-school-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </FormField>
        <FormField label="Subdomain" htmlFor="edit-school-subdomain">
          <Input
            id="edit-school-subdomain"
            placeholder="greenwood"
            pattern="[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?"
            autoCapitalize="none"
            value={subdomain}
            onChange={(event) => setSubdomain(event.target.value)}
          />
          <p className="mt-1 text-xs text-slate-500">
            {subdomain
              ? `Login page: ${subdomain.toLowerCase()}.kdlms.com`
              : "No custom login page - the school signs in at the main site."}
          </p>
        </FormField>
        <FormField label="Freemium" htmlFor="edit-school-freemium">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <Checkbox
              id="edit-school-freemium"
              checked={freemium}
              onChange={() => setFreemium((value) => !value)}
            />
            Mark this school as freemium
          </label>
          <p className="mt-1 text-xs text-slate-500">
            Keeps the school writable regardless of whatever package it's assigned (or not assigned
            at all).
          </p>
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CreateSchoolAdminCard({
  schoolId,
  onCreated,
}: {
  schoolId: string;
  onCreated: () => void;
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreateUserResult | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await createSchoolAdmin(schoolId, { firstName, lastName, email });
      setCreated(result);
      setFirstName("");
      setLastName("");
      setEmail("");
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create school admin");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <h2 className="text-sm font-semibold text-slate-900">Create a school admin</h2>
      <p className="mt-1 text-sm text-slate-500">
        A welcome email with sign-in details is sent to them.
      </p>

      {created && (
        <Alert variant="success" className="mt-4">
          <p>
            <strong>{created.user.email}</strong> has been created and sent a welcome email.
          </p>
          <div className="mt-2">
            <CredentialsReveal
              email={created.user.email}
              temporaryPassword={created.temporaryPassword}
            />
          </div>
        </Alert>
      )}

      <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="First name" htmlFor="admin-first-name">
            <Input
              id="admin-first-name"
              required
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </FormField>
          <FormField label="Last name" htmlFor="admin-last-name">
            <Input
              id="admin-last-name"
              required
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </FormField>
        </div>
        <FormField label="Email" htmlFor="admin-email">
          <Input
            id="admin-email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Creating…" : "Create school admin"}
        </Button>
      </form>
    </Card>
  );
}

type SchoolAdminsLoadState =
  | { kind: "loading" }
  | { kind: "loaded"; admins: SchoolUserView[] }
  | { kind: "error"; message: string };

const USER_STATUS_VARIANT: Record<SchoolUserView["status"], "success" | "neutral"> = {
  ACTIVE: "success",
  DISABLED: "neutral",
};

/**
 * The school's SCHOOL_ADMIN/BRANCH_ADMIN users, as the system admin sees them - listing so
 * support can find who to help, and a per-row password reset for when one is locked out.
 * Teachers/guardians aren't shown here; enable/disable stays a school-admin action elsewhere.
 */
function SchoolAdminsCard({ schoolId, refreshKey }: { schoolId: string; refreshKey: number }) {
  const adminCan = useAdminCan();
  const [state, setState] = useState<SchoolAdminsLoadState>({ kind: "loading" });
  const [pendingReset, setPendingReset] = useState<SchoolUserView | null>(null);
  const [justReset, setJustReset] = useState<{ email: string; temporaryPassword: string } | null>(
    null,
  );
  const [impersonating, setImpersonating] = useState<SchoolUserView | null>(null);
  const [editing, setEditing] = useState<SchoolUserView | null>(null);

  function fetchAdmins() {
    listSchoolAdmins(schoolId)
      .then((page) => setState({ kind: "loaded", admins: page.content }))
      .catch((error: unknown) =>
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load admins",
        }),
      );
  }

  // Only fetches - no synchronous setState here, so a schoolId/refreshKey change re-fetches
  // without an extra render; load() below (used after a mutation) resets to "loading" explicitly.
  useEffect(fetchAdmins, [schoolId, refreshKey]);

  function load() {
    setState({ kind: "loading" });
    fetchAdmins();
  }

  async function confirmReset() {
    if (!pendingReset) return;
    const result = await resetUserPassword(schoolId, pendingReset.id);
    setJustReset({ email: result.user.email, temporaryPassword: result.temporaryPassword });
    setPendingReset(null);
    load();
  }

  return (
    <Card className="p-0">
      <div className="p-6 pb-0">
        <h2 className="text-sm font-semibold text-slate-900">Admins</h2>
        <p className="mt-1 text-sm text-slate-500">
          This school's SCHOOL_ADMIN and BRANCH_ADMIN users.
          {adminCan("SCHOOL_USER_MANAGE") && " Edit a SCHOOL_ADMIN's name or email."}
          {adminCan("SCHOOL_USER_PASSWORD_RESET") && " Reset a password for one who's locked out."}
          {adminCan("USER_IMPERSONATE") &&
            " Impersonate an active SCHOOL_ADMIN to see the portal exactly as they do."}
        </p>
      </div>

      <div className="p-6">
        {state.kind === "loading" && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Loading…
          </div>
        )}
        {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}

        {justReset && (
          <Alert variant="success" className="mb-4">
            <p>
              <strong>{justReset.email}</strong>&apos;s password was reset and a new sign-in email
              was sent.
            </p>
            <div className="mt-2">
              <CredentialsReveal
                email={justReset.email}
                temporaryPassword={justReset.temporaryPassword}
              />
            </div>
          </Alert>
        )}

        {state.kind === "loaded" && state.admins.length === 0 && (
          <EmptyState
            title="No admins yet"
            description={
              adminCan("SCHOOL_USER_MANAGE") ? "Create the school's first admin below." : undefined
            }
          />
        )}

        {state.kind === "loaded" && state.admins.length > 0 && (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Name</TableHeaderCell>
                <TableHeaderCell>Email</TableHeaderCell>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Branch</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Last login</TableHeaderCell>
                <TableHeaderCell>Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {state.admins.map((admin) => (
                <TableRow key={admin.id}>
                  <TableCell label="Name">
                    {admin.firstName} {admin.lastName}
                  </TableCell>
                  <TableCell label="Email">{admin.email}</TableCell>
                  <TableCell label="Role">{admin.role}</TableCell>
                  <TableCell label="Branch">{admin.branchName ?? "—"}</TableCell>
                  <TableCell label="Status">
                    <Badge variant={USER_STATUS_VARIANT[admin.status]}>{admin.status}</Badge>
                  </TableCell>
                  <TableCell label="Last login">
                    {admin.lastLoginAt ? formatInstant(admin.lastLoginAt) : "Never"}
                  </TableCell>
                  <TableCell label="Actions">
                    <div className="flex flex-wrap gap-2">
                      {adminCan("SCHOOL_USER_MANAGE") && admin.role === "SCHOOL_ADMIN" && (
                        <Button variant="secondary" onClick={() => setEditing(admin)}>
                          Edit
                        </Button>
                      )}
                      {adminCan("SCHOOL_USER_PASSWORD_RESET") && (
                        <Button variant="secondary" onClick={() => setPendingReset(admin)}>
                          Reset password
                        </Button>
                      )}
                      {adminCan("USER_IMPERSONATE") &&
                        admin.role === "SCHOOL_ADMIN" &&
                        admin.status === "ACTIVE" && (
                          <Button variant="secondary" onClick={() => setImpersonating(admin)}>
                            Impersonate
                          </Button>
                        )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {pendingReset && (
        <ConfirmDialog
          title="Reset this admin's password?"
          message={
            <>
              <strong>
                {pendingReset.firstName} {pendingReset.lastName}
              </strong>
              &apos;s current password stops working immediately and they're signed out of any
              active session. A welcome email with the new sign-in details is sent to them.
            </>
          }
          confirmLabel="Reset password"
          variant="danger"
          onConfirm={confirmReset}
          onClose={() => setPendingReset(null)}
        />
      )}

      {impersonating && (
        <ImpersonateDialog
          schoolId={schoolId}
          admin={impersonating}
          onClose={() => setImpersonating(null)}
        />
      )}

      {editing && (
        <EditSchoolAdminModal
          schoolId={schoolId}
          admin={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </Card>
  );
}

interface EditSchoolAdminModalProps {
  schoolId: string;
  admin: SchoolUserView;
  onClose: () => void;
  onSaved: () => void;
}

/** Full-replace edit of a school's SCHOOL_ADMIN - the system-admin twin of AdministratorsPage's own edit form. */
function EditSchoolAdminModal({ schoolId, admin, onClose, onSaved }: EditSchoolAdminModalProps) {
  const [firstName, setFirstName] = useState(admin.firstName);
  const [lastName, setLastName] = useState(admin.lastName);
  const [email, setEmail] = useState(admin.email);
  const [phone, setPhone] = useState(admin.phone ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await updateSchoolAdmin(schoolId, admin.id, {
        firstName,
        lastName,
        email,
        phone: phone || undefined,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update administrator");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Edit administrator">
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="First name" htmlFor="school-admin-first-name">
            <Input
              id="school-admin-first-name"
              required
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </FormField>
          <FormField label="Last name" htmlFor="school-admin-last-name">
            <Input
              id="school-admin-last-name"
              required
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </FormField>
        </div>
        <FormField label="Email" htmlFor="school-admin-email">
          <Input
            id="school-admin-email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>
        <p className="-mt-2 text-xs text-slate-500">
          Changing the email signs this administrator out of their current session.
        </p>
        <FormField label="Phone" htmlFor="school-admin-phone">
          <Input
            id="school-admin-phone"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type SubscriptionLoadState =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "loaded"; subscription: SubscriptionView }
  | { kind: "error"; message: string };

type SubscriptionPendingAction = "suspend" | "cancel";

const SUBSCRIPTION_STATUS_VARIANT: Record<
  SubscriptionView["status"],
  "success" | "warning" | "danger" | "neutral"
> = {
  ACTIVE: "success",
  SUSPENDED: "warning",
  EXPIRED: "danger",
  CANCELLED: "neutral",
};

/**
 * The school's current subscription, plan/limit enforcement's system-admin
 * side: assign a package, and suspend/resume/cancel the live one. A school
 * with no subscription assigned is locked to read-only elsewhere in the
 * portal (see shared.config.SubscriptionWriteGuardFilter) - this card is
 * where a system admin fixes that.
 */
/**
 * Also reused by the creator detail page - a creator tenant's id is a school id. `audience`
 * narrows the assignable packages to the tenant's own kind (creators Phase C3).
 */
export function SubscriptionCard({
  schoolId,
  audience = "SCHOOL",
}: {
  schoolId: string;
  audience?: PackageAudience;
}) {
  const canManage = useAdminCan()("SCHOOL_SUBSCRIPTION_MANAGE");
  const [state, setState] = useState<SubscriptionLoadState>({ kind: "loading" });
  const [assignOpen, setAssignOpen] = useState(false);
  const [pending, setPending] = useState<SubscriptionPendingAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function fetchSubscription() {
    getCurrentSubscription(schoolId)
      .then((subscription) => setState({ kind: "loaded", subscription }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) {
          setState({ kind: "none" });
          return;
        }
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load subscription",
        });
      });
  }

  // Only fetches - no synchronous setState here, so a schoolId change re-fetches without
  // an extra render; load() below (used after a mutation) resets to "loading" explicitly.
  useEffect(fetchSubscription, [schoolId]);

  function load() {
    setState({ kind: "loading" });
    fetchSubscription();
  }

  async function resume(subscriptionId: string) {
    setActionError(null);
    try {
      await resumeSubscription(schoolId, subscriptionId);
      load();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "That action failed");
    }
  }

  // Confirmation dialogs call this directly so a failure surfaces inside the
  // dialog (via ConfirmDialog's own error handling) rather than closing it.
  async function confirmAndRun(
    action: (schoolId: string, subscriptionId: string) => Promise<void>,
    subscriptionId: string,
  ) {
    await action(schoolId, subscriptionId);
    setPending(null);
    load();
  }

  return (
    <Card>
      <h2 className="text-sm font-semibold text-slate-900">Subscription</h2>

      {state.kind === "loading" && (
        <div className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading…
        </div>
      )}
      {state.kind === "error" && (
        <Alert variant="error" className="mt-3">
          {state.message}
        </Alert>
      )}
      {actionError && (
        <Alert variant="error" className="mt-3">
          {actionError}
        </Alert>
      )}

      {state.kind === "none" && (
        <>
          <p className="mt-1 text-sm text-slate-500">
            {audience === "CREATOR"
              ? "No subscription has been assigned yet - this tutor is on the Free plan until one is."
              : "No subscription has been assigned yet - this school's portal is read-only until one is."}
          </p>
          {canManage && (
            <Button className="mt-3" onClick={() => setAssignOpen(true)}>
              Assign package
            </Button>
          )}
        </>
      )}

      {state.kind === "loaded" && (
        <>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-slate-900">{state.subscription.packageName}</p>
              <p className="text-sm text-slate-500">
                {state.subscription.endDate === null
                  ? `Since ${formatLongDate(state.subscription.startDate)} · no end date`
                  : `${formatDateRange(state.subscription.startDate, state.subscription.endDate)} (${state.subscription.daysRemaining} days left)`}
              </p>
            </div>
            <Badge variant={SUBSCRIPTION_STATUS_VARIANT[state.subscription.status]}>
              {state.subscription.status}
            </Badge>
          </div>
          {canManage && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setAssignOpen(true)}>
                Assign new package
              </Button>
              {state.subscription.status === "ACTIVE" && (
                <Button variant="secondary" onClick={() => setPending("suspend")}>
                  Suspend
                </Button>
              )}
              {state.subscription.status === "SUSPENDED" && (
                <Button variant="secondary" onClick={() => resume(state.subscription.id)}>
                  Resume
                </Button>
              )}
              {(state.subscription.status === "ACTIVE" ||
                state.subscription.status === "SUSPENDED") && (
                <Button variant="danger" onClick={() => setPending("cancel")}>
                  Cancel
                </Button>
              )}
            </div>
          )}
        </>
      )}

      {assignOpen && (
        <AssignSubscriptionModal
          schoolId={schoolId}
          audience={audience}
          onClose={() => setAssignOpen(false)}
          onAssigned={() => {
            setAssignOpen(false);
            load();
          }}
        />
      )}

      {pending === "suspend" && state.kind === "loaded" && (
        <ConfirmDialog
          title="Suspend this subscription?"
          message={<>The school's portal becomes read-only until the subscription is resumed.</>}
          confirmLabel="Suspend"
          onConfirm={() => confirmAndRun(suspendSubscription, state.subscription.id)}
          onClose={() => setPending(null)}
        />
      )}
      {pending === "cancel" && state.kind === "loaded" && (
        <ConfirmDialog
          title="Cancel this subscription?"
          message={
            <>
              The school's portal becomes read-only immediately. This can't be undone from here -
              assign a new package to restore access.
            </>
          }
          confirmLabel="Cancel subscription"
          variant="danger"
          onConfirm={() => confirmAndRun(cancelSubscription, state.subscription.id)}
          onClose={() => setPending(null)}
        />
      )}
    </Card>
  );
}

/** A grantable feature, its label (matching PackagesPage's badges), and the package flag it mirrors. */
interface GrantableFeatureOption {
  feature: GrantableFeature;
  label: string;
  packageFlag: keyof PackageView;
  audiences: PackageAudience[];
}

const GRANTABLE_FEATURES: GrantableFeatureOption[] = [
  {
    feature: "COMMUNICATION",
    label: "Messaging",
    packageFlag: "communication",
    audiences: ["SCHOOL", "CREATOR"],
  },
  { feature: "TIMETABLE", label: "Timetables", packageFlag: "timetable", audiences: ["SCHOOL"] },
  {
    feature: "LESSON_NOTES",
    label: "Lesson notes",
    packageFlag: "lessonNotes",
    audiences: ["SCHOOL", "CREATOR"],
  },
  {
    feature: "AI_LESSON_NOTES",
    label: "AI lesson notes",
    packageFlag: "aiLessonNotes",
    audiences: ["SCHOOL", "CREATOR"],
  },
  {
    feature: "TAKE_HOME_QUIZ",
    label: "CBT/Quizzes",
    packageFlag: "takeHomeQuiz",
    audiences: ["SCHOOL", "CREATOR"],
  },
  {
    feature: "INTERACTIVE_QUESTIONS",
    label: "Interactive questions",
    packageFlag: "interactiveQuestions",
    audiences: ["SCHOOL", "CREATOR"],
  },
  { feature: "BILLING", label: "Fees & bills", packageFlag: "billing", audiences: ["SCHOOL"] },
  {
    feature: "ON_DEMAND_LEARNING",
    label: "Learning",
    packageFlag: "onDemandLearning",
    audiences: ["SCHOOL", "CREATOR"],
  },
  {
    feature: "LEARNING_MEDIA",
    label: "Learning media",
    packageFlag: "learningMedia",
    audiences: ["SCHOOL", "CREATOR"],
  },
  {
    feature: "INTERACTIVE_VIDEO",
    label: "Interactive video",
    packageFlag: "interactiveVideo",
    audiences: ["SCHOOL"],
  },
  {
    feature: "STUDENT_LOGINS",
    label: "Student logins",
    packageFlag: "studentLogins",
    audiences: ["SCHOOL"],
  },
  {
    feature: "STAFF_ATTENDANCE",
    label: "Staff clock-in",
    packageFlag: "staffAttendance",
    audiences: ["SCHOOL"],
  },
  {
    feature: "STUDENT_INSIGHTS",
    label: "Student insights",
    packageFlag: "studentInsights",
    audiences: ["SCHOOL"],
  },
  {
    feature: "NEWSLETTERS",
    label: "Newsletters",
    packageFlag: "newsletters",
    audiences: ["SCHOOL"],
  },
  { feature: "AI_REMARKS", label: "AI remarks", packageFlag: "aiRemarks", audiences: ["SCHOOL"] },
  {
    feature: "AI_AGENT",
    label: "AI Agent",
    packageFlag: "aiAgent",
    audiences: ["SCHOOL", "CREATOR"],
  },
  {
    feature: "GUARDIAN_ACCESS",
    label: "Guardian access",
    packageFlag: "guardianAccess",
    audiences: ["CREATOR"],
  },
  {
    feature: "PLATFORM_VIDEO",
    label: "Platform Video Conferencing",
    packageFlag: "platformVideo",
    audiences: ["CREATOR"],
  },
];

/**
 * The grants that carry their own monthly limit. AI lesson notes and AI remarks draw on the one AI
 * generations pool; the AI Agent has its own message allowance.
 */
const AI_FEATURES: GrantableFeature[] = ["AI_LESSON_NOTES", "AI_REMARKS", "AI_AGENT"];

function limitLabel(feature: GrantableFeature): string {
  return feature === "AI_AGENT" ? "Monthly messages" : "Monthly AI generations";
}

type FeatureGrantsLoadState =
  | { kind: "loading" }
  | { kind: "loaded"; grants: FeatureGrantView[]; currentPackage: PackageView | null }
  | { kind: "error"; message: string };

/**
 * Features turned on for this one tenant on top of its package (subscription.domain.SchoolFeatureGrant),
 * without changing the package for every other school on it. Grant-only: a feature the package
 * already includes shows as "In package" and can't be toggled here. A grant only counts while the
 * school has an active subscription. Each checkbox saves right away.
 */
export function FeatureGrantsCard({
  schoolId,
  audience = "SCHOOL",
}: {
  schoolId: string;
  audience?: PackageAudience;
}) {
  const canManage = useAdminCan()("SCHOOL_FEATURE_GRANT_MANAGE");
  const [state, setState] = useState<FeatureGrantsLoadState>({ kind: "loading" });
  const [busy, setBusy] = useState<GrantableFeature | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [aiLimits, setAiLimits] = useState<Partial<Record<GrantableFeature, string>>>({});

  function fetchGrants() {
    const currentPackage = getCurrentSubscription(schoolId)
      .then((subscription) => getPackage(subscription.packageId))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      });
    Promise.all([listFeatureGrants(schoolId), currentPackage])
      .then(([grants, pkg]) => {
        setState({ kind: "loaded", grants, currentPackage: pkg });
        setAiLimits(
          Object.fromEntries(
            AI_FEATURES.map((feature) => {
              const limit = grants.find((grant) => grant.feature === feature)?.aiGenerationLimit;
              return [feature, limit != null ? String(limit) : ""];
            }),
          ),
        );
      })
      .catch((error: unknown) =>
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load extra features",
        }),
      );
  }

  useEffect(fetchGrants, [schoolId]);

  async function run(feature: GrantableFeature, action: () => Promise<unknown>) {
    setBusy(feature);
    setActionError(null);
    try {
      await action();
      fetchGrants();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "That change failed");
    } finally {
      setBusy(null);
    }
  }

  function toggle(feature: GrantableFeature, granted: boolean) {
    if (granted) {
      void run(feature, () => removeFeatureGrant(schoolId, feature));
      return;
    }
    if (AI_FEATURES.includes(feature)) {
      const limit = Number(aiLimits[feature] ?? "");
      if (!Number.isInteger(limit) || limit < 1) {
        const label = GRANTABLE_FEATURES.find((option) => option.feature === feature)?.label;
        const unit = feature === "AI_AGENT" ? "monthly messages" : "monthly AI generations";
        setActionError(`Enter the ${unit} (at least 1) before turning on ${label}.`);
        return;
      }
      void run(feature, () => saveFeatureGrant(schoolId, feature, limit));
      return;
    }
    void run(feature, () => saveFeatureGrant(schoolId, feature));
  }

  const options = GRANTABLE_FEATURES.filter((option) => option.audiences.includes(audience));

  return (
    <Card>
      <h2 className="text-sm font-semibold text-slate-900">Extra features</h2>
      <p className="mt-1 text-sm text-slate-500">
        Turn a feature on for this {audience === "CREATOR" ? "tutor" : "school"} only, without
        changing its package. Extra features only work while there is an active subscription.
      </p>

      {state.kind === "loading" && (
        <div className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading…
        </div>
      )}
      {state.kind === "error" && (
        <Alert variant="error" className="mt-3">
          {state.message}
        </Alert>
      )}
      {actionError && (
        <Alert variant="error" className="mt-3">
          {actionError}
        </Alert>
      )}

      {state.kind === "loaded" && (
        <ul className="mt-3 divide-y divide-slate-100">
          {options.map((option) => {
            const grant = state.grants.find((item) => item.feature === option.feature);
            const inPackage = state.currentPackage?.[option.packageFlag] === true;
            const id = `feature-grant-${option.feature}`;
            return (
              <li
                key={option.feature}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <label htmlFor={id} className="flex items-center gap-2 text-sm text-slate-900">
                  <Checkbox
                    id={id}
                    checked={inPackage || grant !== undefined}
                    disabled={!canManage || inPackage || busy !== null}
                    onChange={() => toggle(option.feature, grant !== undefined)}
                  />
                  {option.label}
                </label>
                <div className="flex items-center gap-2">
                  {AI_FEATURES.includes(option.feature) && !inPackage && (
                    <>
                      <label htmlFor={`${id}-limit`} className="text-xs text-slate-500">
                        {limitLabel(option.feature)}
                      </label>
                      <Input
                        id={`${id}-limit`}
                        aria-label={`${limitLabel(option.feature)} for ${option.label}`}
                        type="number"
                        min={1}
                        className="w-24"
                        disabled={!canManage}
                        value={aiLimits[option.feature] ?? ""}
                        onChange={(event) =>
                          setAiLimits((current) => ({
                            ...current,
                            [option.feature]: event.target.value,
                          }))
                        }
                      />
                      {canManage && grant && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={
                            busy !== null ||
                            aiLimits[option.feature] === String(grant.aiGenerationLimit)
                          }
                          onClick={() => {
                            const limit = Number(aiLimits[option.feature] ?? "");
                            if (!Number.isInteger(limit) || limit < 1) {
                              setActionError(`${limitLabel(option.feature)} must be at least 1.`);
                              return;
                            }
                            void run(option.feature, () =>
                              saveFeatureGrant(schoolId, option.feature, limit),
                            );
                          }}
                        >
                          Save
                        </Button>
                      )}
                    </>
                  )}
                  {inPackage && <Badge variant="neutral">In package</Badge>}
                  {!inPackage && grant && <Badge variant="brand">Extra</Badge>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

interface AssignSubscriptionModalProps {
  schoolId: string;
  audience: PackageAudience;
  onClose: () => void;
  onAssigned: () => void;
}

function AssignSubscriptionModal({
  schoolId,
  audience,
  onClose,
  onAssigned,
}: AssignSubscriptionModalProps) {
  const [packages, setPackages] = useState<PackageView[] | null>(null);
  const [packageId, setPackageId] = useState("");
  const [billingCycle, setBillingCycle] = useState<BillingCycle | "">("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listPackages(0, 100, audience)
      .then((page) => {
        const active = page.content.filter((pkg) => pkg.status === "ACTIVE");
        setPackages(active);
        setPackageId(active[0]?.id ?? "");
      })
      .catch(() => setPackages([]));
  }, [audience]);

  const selected = packages?.find((pkg) => pkg.id === packageId);
  const selectedIsFree = selected?.free ?? false;
  /** A tutor plan sold on both cycles - the admin picks which one the assignment runs on. */
  const selectedCycles = selected && !selected.free ? cyclesOf(selected) : [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await assignSubscription(schoolId, {
        packageId,
        billingCycle: selectedCycles.length > 1 && billingCycle ? billingCycle : undefined,
        startDate: startDate || undefined,
        endDate: selectedIsFree ? undefined : endDate || undefined,
      });
      onAssigned();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to assign package");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Assign a package">
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}

        {packages === null && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Loading packages…
          </div>
        )}
        {packages?.length === 0 && (
          <Alert variant="warning">No active packages exist yet - create one first.</Alert>
        )}
        {packages !== null && packages.length > 0 && (
          <>
            <FormField label="Package" htmlFor="assign-package">
              <Select
                id="assign-package"
                required
                value={packageId}
                onChange={(event) => {
                  setPackageId(event.target.value);
                  setBillingCycle("");
                }}
              >
                {packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.free ? `${pkg.name} (free)` : pkg.name}
                  </option>
                ))}
              </Select>
            </FormField>
            {selectedCycles.length > 1 && selected && (
              <FormField label="Billing cycle" htmlFor="assign-billing-cycle">
                <Select
                  id="assign-billing-cycle"
                  value={billingCycle || selected.billingCycle}
                  onChange={(event) => setBillingCycle(event.target.value as BillingCycle)}
                >
                  {selectedCycles.map((cycle) => (
                    <option key={cycle} value={cycle}>
                      {cycle === "ANNUAL" ? "Annual" : "Monthly"}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            <p className="text-xs text-slate-500">
              {selectedIsFree
                ? "The free plan never expires - leave the start date blank to start today."
                : "Leave the dates blank to start today and run for one billing cycle. Set an end date to give a complimentary period."}
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Start date (optional)" htmlFor="assign-start-date">
                <DateInput id="assign-start-date" value={startDate} onChange={setStartDate} />
              </FormField>
              {!selectedIsFree && (
                <FormField label="End date (optional)" htmlFor="assign-end-date">
                  <DateInput id="assign-end-date" value={endDate} onChange={setEndDate} />
                </FormField>
              )}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || !packages?.length}>
            {submitting ? "Assigning…" : "Assign"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
