import { useEffect, useState } from "react";
import { me } from "@/api/auth";
import { hasAdminPermission } from "@/auth/adminPermissions";
import { Alert } from "@/components/ui/Alert";
import { Spinner } from "@/components/ui/Spinner";
import { PortalShell } from "@/layouts/PortalShell";
import { SYSTEM_ADMIN_NAV } from "@/layouts/systemAdminNav";
import { useAuthStore } from "@/stores/authStore";
import { useContactEnquiriesUnreadStore } from "@/stores/contactEnquiriesUnreadStore";

export function SystemAdminLayout() {
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;
  const canViewEnquiries = hasAdminPermission(user, "ENQUIRY_VIEW");
  const [failed, setFailed] = useState(false);
  const fetchUnreadEnquiries = useContactEnquiriesUnreadStore((state) => state.fetchIfNeeded);
  // Subscribed only to re-render once the fetch resolves, so the Enquiries badge() re-evaluates.
  useContactEnquiriesUnreadStore((state) => state.count);

  // Their role may have changed since this session was saved, or it may predate roles.
  useEffect(() => {
    me()
      .then(({ adminPermissions = [] }) => {
        const current = useAuthStore.getState().user;
        if (current && current.id === userId) {
          useAuthStore.setState({ user: { ...current, adminPermissions } });
        }
      })
      .catch(() => setFailed(true));
  }, [userId]);

  useEffect(() => {
    if (canViewEnquiries) void fetchUnreadEnquiries();
  }, [canViewEnquiries, fetchUnreadEnquiries]);

  if (!user?.adminPermissions) {
    return (
      <div className="p-6">
        {failed ? (
          <Alert variant="error">
            Couldn&apos;t load your permissions. Refresh the page to try again.
          </Alert>
        ) : (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Loading…
          </div>
        )}
      </div>
    );
  }

  return <PortalShell portalName="System Admin" navItems={SYSTEM_ADMIN_NAV} />;
}
