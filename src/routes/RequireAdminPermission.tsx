import { ShieldCheck } from "lucide-react";
import { Navigate, Outlet } from "react-router";
import { type AdminPermission, hasAdminPermission } from "@/auth/adminPermissions";
import { EmptyState } from "@/components/ui/EmptyState";
import { firstAdminPage } from "@/layouts/systemAdminNav";
import { useAuthStore } from "@/stores/authStore";

/**
 * Wraps the `/admin` routes that need `permission`. Without it, sends the admin to the first page they
 * can open. SystemAdminLayout has already loaded their permissions by the time this renders.
 */
export function RequireAdminPermission({ permission }: { permission: AdminPermission }) {
  const user = useAuthStore((state) => state.user);
  if (hasAdminPermission(user, permission)) return <Outlet />;

  const page = firstAdminPage(user);
  if (page) return <Navigate to={page} replace />;
  return (
    <EmptyState
      icon={ShieldCheck}
      title="No access yet"
      description="Your role doesn't include any pages. Ask a Super Admin to change it."
    />
  );
}
