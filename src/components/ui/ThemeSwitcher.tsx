import { Monitor, Moon, Sun } from "lucide-react";
import { useId } from "react";
import { type ThemeMode, useThemeStore } from "@/stores/themeStore";

const OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

/** Light / Dark / System. Real radio inputs, so the arrow keys work. */
export function ThemeSwitcher({ className = "" }: { className?: string }) {
  const name = useId();
  const mode = useThemeStore((state) => state.mode);
  const setMode = useThemeStore((state) => state.setMode);

  return (
    <fieldset className={`w-full max-w-[14rem] ${className}`}>
      <legend className="sr-only">Theme</legend>
      <div className="flex rounded-control border border-slate-200 bg-white p-1">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <label key={value} className="relative flex-1 cursor-pointer">
            <input
              type="radio"
              name={name}
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
              className="peer sr-only"
            />
            <span
              className="flex min-h-11 flex-col items-center justify-center rounded-control text-xs font-medium
                text-slate-600 hover:text-slate-800 peer-checked:bg-brand-50 peer-checked:text-brand-800
                peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500"
            >
              <Icon className="mb-0.5 h-4 w-4" aria-hidden="true" />
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
