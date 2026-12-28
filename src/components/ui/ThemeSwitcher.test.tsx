import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { useThemeStore } from "@/stores/themeStore";

describe("ThemeSwitcher", () => {
  beforeEach(() => useThemeStore.getState().setMode("system"));

  it("shows the current choice and changes it on click", async () => {
    render(<ThemeSwitcher />);
    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "System" })).toBeChecked();

    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));

    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(useThemeStore.getState().mode).toBe("dark");
  });

  it("changes with the arrow keys", async () => {
    render(<ThemeSwitcher />);
    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "System" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(useThemeStore.getState().mode).toBe("dark");
  });
});
