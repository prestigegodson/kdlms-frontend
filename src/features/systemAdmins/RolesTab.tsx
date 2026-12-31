import { Plus } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  type AdminPermissionView,
  type AdminRoleView,
  createAdminRole,
  deleteAdminRole,
  listAdminPermissions,
  listAdminRoles,
  updateAdminRole,
} from "@/api/systemAdmins";
import type { AdminPermission } from "@/auth/adminPermissions";
import { useAdminCan } from "@/auth/useAdminCan";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";

/** Whoever holds one of these can give anyone, themselves included, every permission. */
const FULL_ACCESS: AdminPermission[] = ["ADMIN_MANAGE", "ADMIN_ROLE_MANAGE"];

type State =
  | { kind: "loading" }
  | { kind: "loaded"; roles: AdminRoleView[]; permissions: AdminPermissionView[] }
  | { kind: "error"; message: string };

type Dialog = { kind: "add" } | { kind: "edit" | "delete"; role: AdminRoleView };

export function RolesTab() {
  const canManage = useAdminCan()("ADMIN_ROLE_MANAGE");
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [dialog, setDialog] = useState<Dialog | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAdminRoles(), listAdminPermissions()])
      .then(([roles, permissions]) => {
        if (!cancelled) setState({ kind: "loaded", roles, permissions });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({ kind: "error", message: getErrorMessage(caught, "Failed to load the roles") });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  function reload() {
    setDialog(null);
    setReloadKey((key) => key + 1);
  }

  function actions(role: AdminRoleView): ActionMenuItem[] {
    if (role.superAdmin) return [];
    if (!canManage) return [{ label: "View", onSelect: () => setDialog({ kind: "edit", role }) }];
    return [
      { label: "Edit", onSelect: () => setDialog({ kind: "edit", role }) },
      {
        label: "Delete",
        variant: "danger",
        separated: true,
        // The server refuses to delete a role someone still has.
        disabled: role.adminCount > 0,
        onSelect: () => setDialog({ kind: "delete", role }),
      },
    ];
  }

  return (
    <div className="space-y-4">
      {canManage && state.kind === "loaded" && (
        <div className="flex sm:justify-end">
          <Button onClick={() => setDialog({ kind: "add" })}>
            <Plus className="h-4 w-4" aria-hidden /> Add role
          </Button>
        </div>
      )}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={4} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && (
        <Card className="p-0">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Permissions</TableHeaderCell>
                <TableHeaderCell>Admins</TableHeaderCell>
                <TableHeaderCell>
                  <span className="sr-only">Actions</span>
                </TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {state.roles.map((role) => (
                <TableRow key={role.id}>
                  <TableCell label="Role">
                    <span className="font-medium text-slate-900">{role.name}</span>
                    {role.superAdmin && (
                      <Badge variant="brand" className="ml-2">
                        Built in
                      </Badge>
                    )}
                    {role.description && (
                      <span className="block text-xs text-slate-500">{role.description}</span>
                    )}
                  </TableCell>
                  <TableCell label="Permissions">
                    {role.superAdmin
                      ? "All"
                      : `${role.permissions.length} of ${state.permissions.length}`}
                  </TableCell>
                  <TableCell label="Admins">{role.adminCount}</TableCell>
                  <TableCell label="Actions">
                    <ActionMenu items={actions(role)} ariaLabel={`Actions for ${role.name}`} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {state.kind === "loaded" && (dialog?.kind === "add" || dialog?.kind === "edit") && (
        <RoleFormModal
          role={dialog.kind === "edit" ? dialog.role : undefined}
          permissions={state.permissions}
          readOnly={!canManage}
          onClose={() => setDialog(null)}
          onSaved={reload}
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete ${dialog.role.name}?`}
          message="No admin has this role. This can't be undone."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={async () => {
            await deleteAdminRole(dialog.role.id);
            reload();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

interface RoleFormModalProps {
  /** Present when editing; absent when adding. */
  role?: AdminRoleView;
  permissions: AdminPermissionView[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}

function RoleFormModal({ role, permissions, readOnly, onClose, onSaved }: RoleFormModalProps) {
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [chosen, setChosen] = useState<AdminPermission[]>(role?.permissions ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const areas = [...new Set(permissions.map(({ area }) => area))];

  /** `permission` and everything it needs. */
  function withRequired(permission: AdminPermission): AdminPermission[] {
    const requires = permissions.find((item) => item.permission === permission)?.requires;
    return requires ? [permission, ...withRequired(requires)] : [permission];
  }

  /** Ticking adds what a permission needs; unticking also drops whatever needs it. */
  function toggle(permission: AdminPermission) {
    setChosen((current) =>
      current.includes(permission)
        ? current.filter((item) => !withRequired(item).includes(permission))
        : [...new Set([...current, ...withRequired(permission)])],
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const request = { name, description: description || undefined, permissions: chosen };
    try {
      await (role ? updateAdminRole(role.id, request) : createAdminRole(request));
      onSaved();
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the role."));
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={role ? (readOnly ? role.name : "Edit role") : "Add role"}
      size="xl"
    >
      <form onSubmit={submit}>
        <fieldset disabled={readOnly} className="space-y-4">
          <FormField label="Name" htmlFor="role-name">
            <Input
              id="role-name"
              required
              maxLength={60}
              placeholder="Support"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
          <FormField label="Description" htmlFor="role-description">
            <Input
              id="role-description"
              maxLength={255}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FormField>
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {areas.map((area) => (
              <fieldset key={area}>
                <legend className="text-sm font-semibold text-slate-900">{area}</legend>
                <div className="mt-2 space-y-2">
                  {permissions
                    .filter((item) => item.area === area)
                    .map(({ permission, label }) => (
                      <div key={permission}>
                        <label className="flex items-start gap-2 text-sm text-slate-700">
                          <Checkbox
                            checked={chosen.includes(permission)}
                            onChange={() => toggle(permission)}
                          />
                          {label}
                        </label>
                        {FULL_ACCESS.includes(permission) && (
                          <p className="ml-6 text-xs text-amber-700">
                            Same as full access: they can give themselves any permission.
                          </p>
                        )}
                      </div>
                    ))}
                </div>
              </fieldset>
            ))}
          </div>
        </fieldset>
        {role && !readOnly && role.adminCount > 0 && (
          <p className="mt-4 text-xs text-slate-500">
            Changes apply straight away to{" "}
            {role.adminCount === 1 ? "the admin" : `all ${role.adminCount} admins`} with this role.
          </p>
        )}
        {error && (
          <Alert variant="error" className="mt-4">
            {error}
          </Alert>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {!readOnly && (
            <Button type="submit" loading={saving} disabled={chosen.length === 0}>
              {role ? "Save changes" : "Add role"}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
