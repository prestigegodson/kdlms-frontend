import { Plus, ShieldCheck } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  type AdminRoleView,
  createSystemAdmin,
  disableSystemAdmin,
  enableSystemAdmin,
  listAdminRoles,
  listSystemAdmins,
  sendSystemAdminPasswordLink,
  type SystemAdminView,
  updateSystemAdmin,
} from "@/api/systemAdmins";
import type { Page } from "@/api/types";
import { useAdminCan } from "@/auth/useAdminCan";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { useAuthStore } from "@/stores/authStore";
import { formatInstant } from "@/utils/date";

const PAGE_SIZE = 20;

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<SystemAdminView> }
  | { kind: "error"; message: string };

type Dialog =
  { kind: "add" } | { kind: "edit" | "disable" | "enable" | "link"; admin: SystemAdminView };

const fullName = (admin: SystemAdminView) => `${admin.firstName} ${admin.lastName}`;

export function AdminsTab() {
  const canManage = useAdminCan()("ADMIN_MANAGE");
  const currentUserId = useAuthStore((state) => state.user?.id);
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listSystemAdmins(query, pageIndex, PAGE_SIZE)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the system admins"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [query, pageIndex, reloadKey]);

  function open(next: Dialog) {
    setNotice(null);
    setDialog(next);
  }

  function done(message: string) {
    setDialog(null);
    setNotice(message);
    setReloadKey((key) => key + 1);
  }

  function actions(admin: SystemAdminView): ActionMenuItem[] {
    if (!canManage) return [];
    const edit: ActionMenuItem = { label: "Edit", onSelect: () => open({ kind: "edit", admin }) };
    if (admin.status === "DISABLED") {
      return [edit, { label: "Enable", onSelect: () => open({ kind: "enable", admin }) }];
    }
    const items: ActionMenuItem[] = [
      edit,
      {
        label: admin.passwordSet ? "Send password reset link" : "Send link again",
        onSelect: () => open({ kind: "link", admin }),
      },
    ];
    if (admin.id !== currentUserId) {
      items.push({
        label: "Disable",
        variant: "danger",
        separated: true,
        onSelect: () => open({ kind: "disable", admin }),
      });
    }
    return items;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={query}
          onChange={(next) => {
            setQuery(next);
            setPageIndex(0);
          }}
          placeholder="Search name or email"
          className="w-full sm:w-72"
        />
        {canManage && (
          <Button onClick={() => open({ kind: "add" })}>
            <Plus className="h-4 w-4" aria-hidden /> Add system admin
          </Button>
        )}
      </div>

      {notice && <Alert variant="success">{notice}</Alert>}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={5} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.page.content.length === 0 && (
        <EmptyState
          icon={ShieldCheck}
          title="No system admins found"
          description={query ? "Try a different search." : undefined}
        />
      )}
      {state.kind === "loaded" && state.page.content.length > 0 && (
        <>
          <Card className="p-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell>Email</TableHeaderCell>
                  <TableHeaderCell>Role</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Last sign-in</TableHeaderCell>
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.page.content.map((admin) => (
                  <TableRow key={admin.id}>
                    <TableCell label="Name" className="font-medium text-slate-900">
                      <span>
                        {fullName(admin)}
                        {admin.id === currentUserId && (
                          <span className="ml-1 font-normal text-slate-500">(you)</span>
                        )}
                      </span>
                    </TableCell>
                    <TableCell label="Email" className="break-all">
                      {admin.email}
                    </TableCell>
                    <TableCell label="Role">{admin.roleName ?? "No role"}</TableCell>
                    <TableCell label="Status">
                      {admin.status === "DISABLED" ? (
                        <Badge variant="neutral">Disabled</Badge>
                      ) : admin.passwordSet ? (
                        <Badge variant="success">Active</Badge>
                      ) : (
                        <Badge variant="warning">Invited</Badge>
                      )}
                    </TableCell>
                    <TableCell label="Last sign-in">
                      {admin.lastLoginAt ? formatInstant(admin.lastLoginAt) : "Never"}
                    </TableCell>
                    <TableCell label="Actions">
                      <ActionMenu
                        items={actions(admin)}
                        ariaLabel={`Actions for ${fullName(admin)}`}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={state.page} onPageChange={setPageIndex} />
        </>
      )}

      {(dialog?.kind === "add" || dialog?.kind === "edit") && (
        <AdminFormModal
          admin={dialog.kind === "edit" ? dialog.admin : undefined}
          isSelf={dialog.kind === "edit" && dialog.admin.id === currentUserId}
          onClose={() => setDialog(null)}
          onSaved={done}
        />
      )}
      {dialog?.kind === "disable" && (
        <ConfirmDialog
          title={`Disable ${fullName(dialog.admin)}?`}
          message="They are signed out and lose access straight away, including inside any school they are logged in to. You can enable them again later."
          confirmLabel="Disable"
          variant="danger"
          onConfirm={async () => {
            await disableSystemAdmin(dialog.admin.id);
            done(`${fullName(dialog.admin)} was disabled.`);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "enable" && (
        <ConfirmDialog
          title={`Enable ${fullName(dialog.admin)}?`}
          message="They can sign in again with the same role."
          confirmLabel="Enable"
          onConfirm={async () => {
            await enableSystemAdmin(dialog.admin.id);
            done(`${fullName(dialog.admin)} was enabled.`);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "link" && (
        <ConfirmDialog
          title="Send a new link?"
          message={
            <>
              <strong className="break-all">{dialog.admin.email}</strong> gets a link to choose a
              password. It works for 48 hours, and any earlier link stops working.
            </>
          }
          confirmLabel="Send link"
          onConfirm={async () => {
            await sendSystemAdminPasswordLink(dialog.admin.id);
            done(`A new link is on its way to ${dialog.admin.email}.`);
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

interface AdminFormModalProps {
  /** Present when editing; absent when adding. */
  admin?: SystemAdminView;
  isSelf: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function AdminFormModal({ admin, isSelf, onClose, onSaved }: AdminFormModalProps) {
  const [roles, setRoles] = useState<AdminRoleView[] | null>(null);
  const [firstName, setFirstName] = useState(admin?.firstName ?? "");
  const [lastName, setLastName] = useState(admin?.lastName ?? "");
  const [email, setEmail] = useState(admin?.email ?? "");
  const [phone, setPhone] = useState(admin?.phone ?? "");
  const [roleId, setRoleId] = useState(admin?.roleId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listAdminRoles()
      .then((loaded) => {
        if (!cancelled) setRoles(loaded);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(getErrorMessage(caught, "Failed to load the roles"));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const details = { firstName, lastName, phone: phone || undefined, roleId };
    try {
      if (admin) {
        await updateSystemAdmin(admin.id, details);
        onSaved("Changes saved.");
      } else {
        const created = await createSystemAdmin({ ...details, email });
        onSaved(`${created.email} was added and emailed a link to choose a password.`);
      }
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the system admin."));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={admin ? "Edit system admin" : "Add system admin"}>
      <form className="space-y-4" onSubmit={submit}>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="First name" htmlFor="system-admin-first-name">
            <Input
              id="system-admin-first-name"
              required
              maxLength={100}
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </FormField>
          <FormField label="Last name" htmlFor="system-admin-last-name">
            <Input
              id="system-admin-last-name"
              required
              maxLength={100}
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </FormField>
        </div>
        <FormField
          label="Email"
          htmlFor="system-admin-email"
          description={
            admin
              ? "The email can't be changed."
              : "They get a link here to choose a password. It works for 48 hours."
          }
        >
          <Input
            id="system-admin-email"
            type="email"
            autoCapitalize="none"
            required
            disabled={!!admin}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>
        <FormField label="Phone" htmlFor="system-admin-phone">
          <Input
            id="system-admin-phone"
            maxLength={30}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </FormField>
        <FormField
          label="Role"
          htmlFor="system-admin-role"
          description={isSelf ? "You can't change your own role." : undefined}
        >
          <Select
            id="system-admin-role"
            required
            disabled={isSelf || roles === null}
            value={roleId}
            onChange={(event) => setRoleId(event.target.value)}
          >
            <option value="">{roles === null && !error ? "Loading…" : "Choose a role…"}</option>
            {roles?.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!roleId}>
            {admin ? "Save changes" : "Add system admin"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
