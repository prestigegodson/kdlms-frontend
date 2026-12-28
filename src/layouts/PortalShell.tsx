import type { LucideIcon } from "lucide-react";
import { ChevronDown, ChevronLeft, Download, X } from "lucide-react";
import {
  type KeyboardEvent,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, Outlet, useLocation } from "react-router";
import type { Role } from "@/api/types";
import { Alert } from "@/components/ui/Alert";
import { AgentButton } from "@/features/agent/components/AgentButton";
import { useAgentAccess } from "@/features/agent/useAgentAccess";
import { HelpButton } from "@/features/onboarding/components/HelpButton";
import { TourRunner } from "@/features/onboarding/components/TourRunner";
import { WelcomeModal } from "@/features/onboarding/components/WelcomeModal";
import { portalForPath } from "@/features/onboarding/eligibility";
import { useInstallApp } from "@/hooks/useInstallApp";
import { ImpersonationBanner } from "@/layouts/ImpersonationBanner";
import { InstallBanner } from "@/layouts/InstallBanner";
import { InstallInstructionsModal } from "@/layouts/InstallInstructionsModal";
import { MobileTabBar } from "@/layouts/MobileTabBar";
import { UpdateBanner } from "@/layouts/UpdateBanner";
import { UserMenu } from "@/layouts/UserMenu";
import { useAgentStore } from "@/stores/agentStore";
import { useAppBarStore } from "@/stores/appBarStore";
import { useAuthStore } from "@/stores/authStore";
import { useNavGroupsStore } from "@/stores/navGroupsStore";
import { useOnboardingStore } from "@/stores/onboardingStore";
import { useSchoolBrandingStore } from "@/stores/schoolBrandingStore";

// Only downloaded by someone who opens the Agent.
const AgentPanel = lazy(() =>
  import("@/features/agent/components/AgentPanel").then((module) => ({
    default: module.AgentPanel,
  })),
);

export interface NavItem {
  label: string;
  href: string;
  icon?: LucideIcon;
  /**
   * Sidebar section this item renders under (e.g. "Academics", "People"),
   * mirroring the backend module split in CLAUDE.md so grouping encodes
   * real structure rather than decorating. Items without a group render
   * ungrouped, above any grouped ones.
   */
  group?: string;
  /** Restricts this item to the given roles within the portal; omit to show it to everyone who reaches the portal. */
  roles?: Role[];
  /**
   * An additional gate evaluated alongside `roles`, for visibility that
   * role membership alone can't express - e.g. Attendance is TEACHER-visible
   * only for a class teacher, never a subject-teacher-only account (see
   * auth/permissions.ts). Omit when `roles` is sufficient on its own.
   */
  visible?: () => boolean;
  /**
   * An unread-count badge rendered as a small pill after the label - e.g.
   * Messages' unread thread count. Return `null`/`0` to render nothing.
   * Evaluated on every render like `visible`, so the caller's own store
   * subscription (not this function) is what triggers the re-render.
   */
  badge?: () => number | null | undefined;
  /**
   * Roles for which this item is a bottom-tab destination below `lg`
   * (mobile-plan.md's MobileTabBar) - composes with, never replaces,
   * `roles`/`visible`. Omit for items that should only ever live in the
   * drawer. At most 4 items per role end up as tabs, in nav-array order;
   * anything past that (and anything without `primary` at all) is reachable
   * via the tab bar's "More" tab, which opens the same drawer.
   */
  primary?: Role[];
  /**
   * Roles for which this item takes a bottom tab only when fewer than 4
   * `primary` items are visible for that role - a seat-filler, never a
   * displacer. E.g. the guardian's Attendance: Fees displaced it from the
   * bar, but when a school isn't entitled to Billing (or Messages), it slots
   * back into the gap. Rendered in nav-array order alongside the primaries.
   */
  primaryFallback?: Role[];
}

interface PortalShellProps {
  portalName: string;
  navItems: NavItem[];
  /**
   * A short, factual label for the topbar's context chip - e.g. the
   * school's current session/term ("2026/2027 · Term 2"). Every recorded
   * score, rating and attendance mark is filed under a term, so naming it
   * here keeps that context visible everywhere without repeating it on
   * every page. Omit for portals with no such context (system admin,
   * guardian).
   */
  contextLabel?: ReactNode;
  /** Rendered above the routed content, e.g. the school portal's subscription plan/limits/expiry banner. */
  banner?: ReactNode;
  /**
   * Named groups (matching `NavItem.group`) that start expanded before any
   * explicit per-user toggle - e.g. the school portal's "Academics", its
   * everyday teaching/records surface, versus "People"/"Administration"'s
   * setup screens. A group is also expanded regardless of this list once it
   * contains the active route (see `renderNav`'s `openGroups` resolution) -
   * this only shapes the very first, un-toggled, off-route render.
   */
  defaultOpenGroups?: string[];
  children?: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The sidebar's brand mark - the "KDLMS" platform wordmark, replaced by the
 * school's own logo wherever `schoolBrandingStore` has one (School and
 * Guardian portals only; System Admin never fetches it, so this always
 * falls back to the wordmark there). `compact` matches the smaller size the
 * mobile topbar site already used for the text. The image is constrained to
 * the shared `h-16` brand bar rather than growing it, so the sidebar's
 * bottom border keeps lining up with the main topbar's across every portal.
 */
function BrandMark({ compact }: { compact?: boolean }) {
  const logoDataUri = useSchoolBrandingStore((state) => state.logoDataUri);
  const schoolName = useSchoolBrandingStore((state) => state.schoolName);

  if (!logoDataUri) {
    return (
      <span
        className={`font-display font-medium text-brand-800 ${compact ? "text-base" : "text-lg"}`}
      >
        KDLMS
      </span>
    );
  }

  return (
    <img
      src={logoDataUri}
      alt={schoolName ?? "School logo"}
      className={`logo-plate min-w-0 w-auto max-w-full object-contain ${compact ? "max-h-8" : "max-h-10"}`}
    />
  );
}

/**
 * The mobile app bar's left-hand content (below `lg` only): a back chevron
 * to whatever `PageHeader` on the current page passed as `backTo`, plus its
 * title - or, on a page with no `PageHeader` (or none carrying a title),
 * the same `BrandMark` the header shows today. Reads `appBarStore`, which
 * `PageHeader` publishes into, so this is the only part of the shell that
 * re-renders on a title change rather than the whole page tree.
 *
 * The title here is deliberately `aria-hidden`: `PageHeader`'s own `<h1>`
 * (visually hidden below `lg` via `sr-only`, see PageHeader.tsx) stays the
 * one accessible heading for the page at every width, so a screen reader
 * never hears the title twice.
 */
function MobileAppBar() {
  const title = useAppBarStore((state) => state.title);
  const backTo = useAppBarStore((state) => state.backTo);

  if (!title) {
    // flex-1 (not just shrink) so this still absorbs the header's leftover
    // width and pushes the right-hand cluster (context chip + UserMenu) to
    // the far edge, the same job the old hamburger+brandmark pair relied on
    // the right cluster's own flex-1 to do.
    return (
      <div className="min-w-0 flex-1 lg:hidden">
        <BrandMark compact />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 lg:hidden">
      {backTo && (
        <Link
          to={backTo}
          aria-label="Back"
          className="-ml-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-slate-600 hover:bg-slate-100"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
      )}
      <p
        key={title}
        aria-hidden="true"
        className="appbar-title min-w-0 flex-1 truncate font-display text-lg font-medium text-slate-900"
      >
        {title}
      </p>
    </div>
  );
}

/**
 * Shared sidebar + header chrome for a portal. The three portal layouts
 * (system admin, school, guardian) each pass their own name and nav items;
 * routed content renders via <Outlet /> unless children are supplied.
 * Nav items are filtered by the current user's role (CLAUDE.md's
 * "navigation by role") and grouped into sections, and the header shows
 * who's signed in via the account menu (see UserMenu).
 *
 * Below the `lg` breakpoint the sidebar becomes an off-canvas drawer, opened
 * either by MobileTabBar's "More" tab or by a nav item that doesn't fit in
 * the tab bar, reusing components/ui/Modal.tsx's focus-trap, Escape-to-close
 * and body-scroll-lock pattern since it is functionally the same kind of
 * modal overlay. The tab bar itself renders up to 4 role-primary
 * destinations (`NavItem.primary`) plus that "More" tab.
 */
export function PortalShell({
  portalName,
  navItems,
  contextLabel,
  banner,
  defaultOpenGroups,
  children,
}: PortalShellProps) {
  const user = useAuthStore((state) => state.user);
  const sessionNotice = useAuthStore((state) => state.sessionNotice);
  const clearSessionNotice = useAuthStore((state) => state.clearSessionNotice);
  const collapsedGroups = useNavGroupsStore((state) => state.collapsed);
  const setGroupCollapsed = useNavGroupsStore((state) => state.setCollapsed);
  const { platform, canInstall, install, instructionsOpen, closeInstructions } = useInstallApp();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerPathname, setDrawerPathname] = useState(location.pathname);
  const drawerRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const portal = portalForPath(location.pathname);
  const canUseAgent = useAgentAccess();
  const agentOpen = useAgentStore((state) => state.open) && canUseAgent;
  const fetchOnboarding = useOnboardingStore((state) => state.fetchIfNeeded);
  const setVisibleNavHrefs = useOnboardingStore((state) => state.setVisibleNavHrefs);

  const visibleNavItems = navItems.filter(
    (item) =>
      (!item.roles || (user && item.roles.includes(user.role))) &&
      (!item.visible || item.visible()),
  );

  // Onboarding guides (features/onboarding) are offered only for pages whose nav item is visible
  // here, so every role/entitlement gate above gates its guide too.
  const visibleNavHrefsKey = visibleNavItems.map((item) => item.href).join("|");
  useEffect(() => {
    setVisibleNavHrefs(visibleNavHrefsKey ? visibleNavHrefsKey.split("|") : []);
  }, [visibleNavHrefsKey, setVisibleNavHrefs]);

  useEffect(() => {
    if (user) {
      fetchOnboarding();
    }
  }, [user, fetchOnboarding]);

  const groups: { name: string | null; items: NavItem[] }[] = [];
  for (const item of visibleNavItems) {
    const groupName = item.group ?? null;
    let group = groups.find((candidate) => candidate.name === groupName);
    if (!group) {
      group = { name: groupName, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }

  // Which single nav item is "active" for the current pathname. Deciding this
  // per-link (e.g. via NavLink's own isActive) breaks down whenever one
  // item's href is a path prefix of another's - e.g. "Assessments"
  // (/school/assessments) and "Grading systems"
  // (/school/assessments/grading) - because both links would independently
  // match and highlight at once. Instead we look at the whole nav set here
  // and pick the longest href that matches, so the most specific item wins.
  const pathname = location.pathname.replace(/\/+$/, "") || "/";
  const activeHref = visibleNavItems
    .filter((item) => {
      if (pathname === item.href) {
        return true;
      }
      // Only treat an item as matching a descendant route once it's deeper
      // than the portal root - otherwise the Dashboard link (e.g. "/school")
      // would light up for every page in the portal.
      return item.href.split("/").length > 2 && pathname.startsWith(`${item.href}/`);
    })
    .reduce<string | null>(
      (longest, item) =>
        longest === null || item.href.length > longest.length ? item.href : longest,
      null,
    );

  // Close the drawer on every navigation so a link tap doesn't leave it open
  // behind the new page. Adjusted during render rather than in an effect -
  // this is the "reset state when a prop changes" case React's docs call
  // out (https://react.dev/learn/you-might-not-need-an-effect) - so there's
  // no extra render-then-close flash.
  if (location.pathname !== drawerPathname) {
    setDrawerPathname(location.pathname);
    setDrawerOpen(false);
  }

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    drawerRef.current?.focus();
    const more = moreRef.current;
    // Body scroll lock while the drawer is open, copied from
    // components/ui/Modal.tsx's identical treatment - the drawer is
    // functionally the same overlay, it just didn't have this before.
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      more?.focus();
    };
  }, [drawerOpen]);

  function handleDrawerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      setDrawerOpen(false);
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const focusable = drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    if (!focusable || focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // A group's open/closed state, most-specific source first: an explicit
  // per-user toggle always wins (even against the active route - a user who
  // deliberately collapsed the group they're currently in stays collapsed);
  // otherwise it's open if it holds the active route or is named in
  // `defaultOpenGroups`, closed otherwise. `idPrefix` keeps the rail's and
  // the drawer's `aria-controls` ids from colliding while the drawer is open
  // and both copies of this nav are mounted at once.
  function isGroupOpen(groupName: string) {
    const key = `${portalName}:${groupName}`;
    const toggled = collapsedGroups[key];
    if (toggled !== undefined) {
      return !toggled;
    }
    const containsActiveItem = groups
      .find((group) => group.name === groupName)
      ?.items.some((item) => item.href === activeHref);
    return containsActiveItem || (defaultOpenGroups?.includes(groupName) ?? false);
  }

  // Labelled once, on the sidebar's copy - the drawer's own dialog already
  // carries `${portalName} navigation` as its aria-label, so leaving this
  // one unlabelled keeps that an unambiguous query even while the drawer
  // (and its own copy of this nav) is open.
  function renderNav(label: string | undefined, idPrefix: string) {
    return (
      <nav aria-label={label} className="flex-1 overflow-y-auto overscroll-contain p-4">
        {groups.map((group, index) => {
          const groupName = group.name;
          const open = groupName === null || isGroupOpen(groupName);
          const bodyId = `${idPrefix}-nav-group-${index}`;
          // Roll an unread/other badge up onto a collapsed group's own
          // header, so e.g. a collapsed Academics doesn't silently hide the
          // Messages unread count.
          const groupBadge = group.items.some((item) => !!item.badge?.());
          return (
            <div key={groupName ?? `ungrouped-${index}`} className={index > 0 ? "mt-6" : ""}>
              {groupName && (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={bodyId}
                  onClick={() => setGroupCollapsed(`${portalName}:${groupName}`, open)}
                  className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400 hover:text-slate-600 mobile:min-h-11"
                >
                  <span className="flex items-center gap-1.5">
                    {groupName}
                    {!open && groupBadge && (
                      <span className="h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden="true" />
                    )}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              )}
              {open && (
                <ul id={bodyId} className={groupName ? "mt-2 space-y-1" : "space-y-1"}>
                  {group.items.map((item) => {
                    const isActive = item.href === activeHref;
                    const badgeCount = item.badge?.();
                    return (
                      <li key={item.href}>
                        <Link
                          to={item.href}
                          aria-current={isActive ? "page" : undefined}
                          className={`flex items-center gap-2.5 rounded-control px-2.5 py-2 text-sm transition-colors ${
                            isActive
                              ? "bg-brand-50 font-medium text-brand-800"
                              : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {item.icon && (
                            <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          <span className="flex-1">{item.label}</span>
                          {!!badgeCount && (
                            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1.5 text-xs font-medium text-white">
                              {badgeCount > 99 ? "99+" : badgeCount}
                              <span className="sr-only"> unread</span>
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    );
  }

  return (
    // The Agent panel sits beside the page from `lg` up, so make room rather than cover its buttons.
    <div className={`flex min-h-screen flex-col ${agentOpen ? "lg:pr-agent" : ""}`}>
      <ImpersonationBanner />
      <div className="flex flex-1">
        {/* Desktop rail - sticky + viewport-height so its own nav scrolls
            independently of the page instead of the whole page needing to
            scroll to reach items below the fold (see the file-level history:
            without this, `renderNav`'s `overflow-y-auto` had no bounded box
            to actually scroll, since `align-items: stretch` on the flex row
            above stretched the aside to page height, not viewport height). */}
        <aside
          data-tour="sidebar"
          className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white"
        >
          <div className="flex h-16 min-w-0 shrink-0 items-center border-b border-slate-200 px-6">
            <BrandMark />
          </div>
          <p className="shrink-0 px-6 pt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">
            {portalName}
          </p>
          {renderNav(`${portalName} navigation`, "rail")}
        </aside>

        {/* Mobile drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="overlay-fade fixed inset-0 bg-slate-900/50"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <div
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label={`${portalName} navigation`}
              tabIndex={-1}
              onKeyDown={handleDrawerKeyDown}
              className="drawer-panel fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overscroll-contain bg-white shadow-xl ring-1 ring-slate-900/5 outline-none"
            >
              <div className="flex h-16 min-w-0 items-center justify-between border-b border-slate-200 px-4">
                <BrandMark />
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="flex h-9 w-9 items-center justify-center rounded-control text-slate-500 hover:bg-slate-100 mobile:h-11 mobile:w-11"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 px-6 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {portalName}
                </p>
                {contextLabel && (
                  <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800">
                    {contextLabel}
                  </span>
                )}
              </div>
              {renderNav(undefined, "drawer")}
              {canInstall && (
                // A <button>, not a NavItem - NavItem.href is required and
                // always renders a Link, but installing is an action, not a
                // route. The permanent fallback for anyone who dismissed
                // InstallBanner or is only discovering the feature now.
                <div className="shrink-0 border-t border-slate-200 p-4">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      install();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-100 mobile:min-h-11"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Install app
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
            <MobileAppBar />
            <div className="flex shrink-0 items-center gap-3 lg:min-w-0 lg:flex-1 lg:justify-between">
              {contextLabel ? (
                <span
                  data-tour="context"
                  className="hidden truncate rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-800 sm:inline-flex"
                >
                  {contextLabel}
                </span>
              ) : (
                <span className="hidden sm:inline-flex" />
              )}
              {user ? (
                <div className="flex items-center gap-1 sm:gap-2">
                  {canUseAgent && <AgentButton />}
                  {portal && <HelpButton portal={portal} />}
                  <UserMenu user={user} />
                </div>
              ) : (
                <span className="text-sm text-slate-500">Not signed in</span>
              )}
            </div>
          </header>
          <main className="flex-1 pb-tabbar-safe lg:pb-0">
            <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
              {sessionNotice && (
                <Alert variant="info" className="mb-4">
                  <div className="flex items-center justify-between gap-3">
                    <span>{sessionNotice}</span>
                    <button
                      type="button"
                      onClick={clearSessionNotice}
                      className="shrink-0 text-xs font-medium underline underline-offset-2"
                    >
                      Dismiss
                    </button>
                  </div>
                </Alert>
              )}
              <UpdateBanner />
              <InstallBanner />
              {banner}
              {children ?? <Outlet />}
            </div>
          </main>
          <MobileTabBar
            items={visibleNavItems}
            role={user?.role}
            activeHref={activeHref}
            onMore={() => setDrawerOpen(true)}
            moreRef={moreRef}
            drawerOpen={drawerOpen}
            portalName={portalName}
          />
        </div>
      </div>
      {/* Shared by the drawer's Install entry above - InstallBanner owns its
          own copy for its own CTA, but the drawer's fallback needs one too,
          rendered here rather than nested inside the (conditionally
          unmounted) drawer markup. */}
      <InstallInstructionsModal
        open={instructionsOpen}
        onClose={closeInstructions}
        platform={platform}
      />
      {user && agentOpen && (
        <Suspense fallback={null}>
          <AgentPanel navItems={visibleNavItems} role={user.role} />
        </Suspense>
      )}
      {user && portal && (
        <>
          <WelcomeModal portal={portal} role={user.role} />
          <TourRunner portal={portal} role={user.role} />
        </>
      )}
    </div>
  );
}
