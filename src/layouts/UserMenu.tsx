import { BookOpen, KeyRound, LogOut, UserCog } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { ChangePasswordDialog } from "@/features/auth/ChangePasswordDialog";
import { portalForPath } from "@/features/onboarding/eligibility";
import type { AuthenticatedUser } from "@/stores/authStore";
import { useAuthStore } from "@/stores/authStore";
import { initialsOf } from "@/utils/initials";

interface UserMenuProps {
  user: AuthenticatedUser;
}

/**
 * The account menu reachable from every portal's header (see PortalShell) -
 * an avatar button that opens a dropdown with the signed-in user's name and
 * role, the theme switcher and their account actions (change password, log out). Dismissal
 * mirrors components/ui/Modal.tsx: a transparent full-screen overlay behind
 * the panel closes it on click, and Escape closes it and returns focus to
 * the trigger.
 */
export function UserMenu({ user }: UserMenuProps) {
  const logout = useAuthStore((state) => state.logout);
  const impersonation = useAuthStore((state) => state.impersonation);
  const stopImpersonation = useAuthStore((state) => state.stopImpersonation);
  const navigate = useNavigate();
  const portal = portalForPath(useLocation().pathname);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);

  // The panel needs DOM focus for its own onKeyDown to see Escape at all -
  // otherwise focus is still on the trigger button, which never sees a key
  // dispatched while the menu is open (same reasoning as Modal.tsx).
  useEffect(() => {
    if (open) {
      panelRef.current?.focus();
    }
  }, [open]);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleLogout() {
    close();
    logout();
    navigate("/login", { replace: true });
  }

  async function handleStopImpersonation() {
    close();
    // user.schoolId is the school currently being impersonated - the stashed
    // (system-admin) session has none of its own, see AuthenticatedUser's Javadoc.
    const schoolId = user.schoolId;
    const guardian = impersonation?.kind === "GUARDIAN";
    await stopImpersonation();
    if (guardian) {
      navigate("/guardian", { replace: true });
    } else {
      navigate(schoolId ? `/admin/schools/${schoolId}` : "/admin", { replace: true });
    }
  }

  function handleChangePassword() {
    setOpen(false);
    setChangePasswordOpen(true);
  }

  function handleGuides() {
    setOpen(false);
    navigate(`/${portal}/help`);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      close();
    }
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        data-tour="account-menu"
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold
          text-brand-800 transition-colors hover:bg-brand-100 mobile:h-11 mobile:w-11"
      >
        {initialsOf(user)}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={close} aria-hidden="true" />
          <div
            ref={panelRef}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            className="absolute right-0 z-50 mt-2 w-56 rounded-panel border border-slate-200 bg-white py-1
              shadow-lg outline-none"
          >
            <div className="border-b border-slate-100 px-4 py-2">
              <p className="text-sm font-medium text-slate-900">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                {user.role}
              </p>
            </div>
            <div className="border-b border-slate-100 px-3 py-2">
              <ThemeSwitcher />
            </div>
            <div role="menu" aria-label="Account menu">
              {portal && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleGuides}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                >
                  <BookOpen className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  How-to guides
                </button>
              )}
              {/* The backend refuses /auth/change-password for an impersonation token outright
                  (shared.config.ImpersonationGuardFilter) - a sysadmin must never change the
                  target's own credentials, so this is hidden rather than shown-then-403ing. The same
                  goes for a student whose school has turned student password changes off. */}
              {!impersonation && user.canChangePassword !== false && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleChangePassword}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                >
                  <KeyRound className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  Change password
                </button>
              )}
              {impersonation ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleStopImpersonation}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                >
                  <UserCog className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  {impersonation.kind === "GUARDIAN" ? "Back to my account" : "Stop impersonating"}
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                >
                  <LogOut className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  Log out
                </button>
              )}
            </div>
          </div>
        </>
      )}

      <ChangePasswordDialog
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />
    </div>
  );
}
