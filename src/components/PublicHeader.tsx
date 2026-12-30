import { Moon, Sun } from "lucide-react";
import { Link } from "react-router";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { useAuthStore } from "@/stores/authStore";
import { useThemeStore } from "@/stores/themeStore";

/** The top bar of the public tutor and mock exam pages. `signInTo` is where signing in leads, if not home. */
export function PublicHeader({ signInTo }: { signInTo?: string }) {
  const user = useAuthStore((state) => state.user);
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const themeLabel = theme === "dark" ? "Dark" : "Light";
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white px-4 md:static md:px-6">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between md:h-16">
        <div className="flex items-center">
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          <span className="ml-2.5 font-display text-lg font-medium text-brand-800">KDLMS</span>
        </div>
        <div className="flex items-center">
          <ActionMenu
            label={themeLabel}
            ariaLabel={`Theme: ${themeLabel}`}
            items={[
              { label: "Light", icon: Sun, onSelect: () => setTheme("light") },
              { label: "Dark", icon: Moon, onSelect: () => setTheme("dark") },
            ]}
          />
          {!user && (
            <Link
              to="/login"
              state={signInTo && { from: { pathname: signInTo, search: "" } }}
              className="ml-3 flex h-11 items-center px-1 text-sm font-medium text-brand-500 md:h-10 md:rounded-control md:border md:border-slate-300 md:px-4 md:text-slate-900 md:hover:border-brand-200 md:hover:bg-brand-50"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
