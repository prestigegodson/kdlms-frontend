import { apiFetch } from "@/api/client";
import type { Page } from "@/api/types";
import type { AdminPermission } from "@/auth/adminPermissions";

/** Mirrors backend identity.application.port.in.ManageSystemAdminsUseCase.SystemAdminView. */
export interface SystemAdminView {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  roleId: string | null;
  roleName: string | null;
  status: "ACTIVE" | "DISABLED";
  /** False until they follow the emailed link and choose a password. */
  passwordSet: boolean;
  lastLoginAt: string | null;
}

export interface UpdateSystemAdminRequest {
  firstName: string;
  lastName: string;
  phone?: string;
  roleId: string;
}

export interface CreateSystemAdminRequest extends UpdateSystemAdminRequest {
  email: string;
}

/** Mirrors backend identity.application.port.in.ManageAdminRolesUseCase.AdminRoleView. */
export interface AdminRoleView {
  id: string;
  name: string;
  description: string | null;
  /** The built-in role that holds every permission and can't be changed. */
  superAdmin: boolean;
  permissions: AdminPermission[];
  adminCount: number;
}

export interface AdminPermissionView {
  permission: AdminPermission;
  area: string;
  label: string;
  /** The permission this one is useless without. */
  requires: AdminPermission | null;
}

export interface SaveAdminRoleRequest {
  name: string;
  description?: string;
  permissions: AdminPermission[];
}

const ADMINS = "/api/v1/admin/system-admins";
const ROLES = "/api/v1/admin/roles";

export function listSystemAdmins(query = "", page = 0, size = 20): Promise<Page<SystemAdminView>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (query) params.set("query", query);
  return apiFetch<Page<SystemAdminView>>(`${ADMINS}?${params.toString()}`);
}

export function createSystemAdmin(request: CreateSystemAdminRequest): Promise<SystemAdminView> {
  return apiFetch<SystemAdminView>(ADMINS, { method: "POST", body: JSON.stringify(request) });
}

export function updateSystemAdmin(
  id: string,
  request: UpdateSystemAdminRequest,
): Promise<SystemAdminView> {
  return apiFetch<SystemAdminView>(`${ADMINS}/${id}`, {
    method: "PUT",
    body: JSON.stringify(request),
  });
}

export function enableSystemAdmin(id: string): Promise<void> {
  return apiFetch<void>(`${ADMINS}/${id}/enable`, { method: "POST" });
}

export function disableSystemAdmin(id: string): Promise<void> {
  return apiFetch<void>(`${ADMINS}/${id}/disable`, { method: "POST" });
}

/** Emails a fresh set-password link, which cancels any earlier one. */
export function sendSystemAdminPasswordLink(id: string): Promise<void> {
  return apiFetch<void>(`${ADMINS}/${id}/password-link`, { method: "POST" });
}

export function listAdminRoles(): Promise<AdminRoleView[]> {
  return apiFetch<AdminRoleView[]>(ROLES);
}

export function listAdminPermissions(): Promise<AdminPermissionView[]> {
  return apiFetch<AdminPermissionView[]>(`${ROLES}/permissions`);
}

export function createAdminRole(request: SaveAdminRoleRequest): Promise<AdminRoleView> {
  return apiFetch<AdminRoleView>(ROLES, { method: "POST", body: JSON.stringify(request) });
}

export function updateAdminRole(id: string, request: SaveAdminRoleRequest): Promise<AdminRoleView> {
  return apiFetch<AdminRoleView>(`${ROLES}/${id}`, {
    method: "PUT",
    body: JSON.stringify(request),
  });
}

export function deleteAdminRole(id: string): Promise<void> {
  return apiFetch<void>(`${ROLES}/${id}`, { method: "DELETE" });
}
