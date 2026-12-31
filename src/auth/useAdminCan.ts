import { type AdminPermission, hasAdminPermission } from "@/auth/adminPermissions";
import { useAuthStore } from "@/stores/authStore";

/** `const adminCan = useAdminCan(); adminCan("SCHOOL_MANAGE")` - what the signed-in system admin may do. */
export function useAdminCan(): (permission: AdminPermission) => boolean {
  const user = useAuthStore((state) => state.user);
  return (permission) => hasAdminPermission(user, permission);
}
