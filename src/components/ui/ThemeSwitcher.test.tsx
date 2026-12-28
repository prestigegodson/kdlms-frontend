import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { initTheme, useThemeStore } from "@/stores/themeStore";

describe("ThemeSwitcher", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => undefined }));
    initTheme();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("offers only light and dark, with the device's theme selected", () => {
    render(<ThemeSwitcher />);
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: "Light" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
  });

  it("changes on click", async () => {
    render(<ThemeSwitcher />);
    await userEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(screen.getByRole("radio", { name: "Light" })).toBeChecked();
    expect(useThemeStore.getState().theme).toBe("light");
  });

  it("changes with the arrow keys", async () => {
    render(<ThemeSwitcher />);
    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(useThemeStore.getState().theme).toBe("light");
  });
});
