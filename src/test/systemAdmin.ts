import { ADMIN_PERMISSIONS, type AdminPermission } from "@/auth/adminPermissions";
import { useAuthStore } from "@/stores/authStore";

/** Signs in a system admin holding only `permissions`, or every one (a Super Admin) when omitted. */
export function signInAsSystemAdmin(permissions: readonly AdminPermission[] = ADMIN_PERMISSIONS) {
  useAuthStore.setState({
    user: {
      id: "sysadmin-1",
      email: "root@kdlms.com",
      firstName: "Root",
      lastName: "Admin",
      role: "SYSTEM_ADMIN",
      adminPermissions: [...permissions],
    },
    accessToken: "sysadmin-access",
    refreshToken: "sysadmin-refresh",
  });
}
