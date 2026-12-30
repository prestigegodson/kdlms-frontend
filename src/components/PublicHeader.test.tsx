import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PublicHeader } from "@/components/PublicHeader";
import { type AuthenticatedUser, useAuthStore } from "@/stores/authStore";
import { useThemeStore } from "@/stores/themeStore";

function renderHeader() {
  render(
    <MemoryRouter>
      <PublicHeader />
    </MemoryRouter>,
  );
}

describe("PublicHeader", () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null });
    useThemeStore.getState().setTheme("light");
  });

  afterEach(() => {
    useAuthStore.setState({ user: null });
    useThemeStore.getState().setTheme("light");
    localStorage.clear();
  });

  it("changes the theme from the drop-down", async () => {
    renderHeader();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Theme: Light" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Dark" }));
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(screen.getByRole("button", { name: "Theme: Dark" })).toHaveTextContent("Dark");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("keeps the drop-down for someone signed in", () => {
    useAuthStore.setState({ user: { id: "u1", role: "LEARNER" } as AuthenticatedUser });
    renderHeader();
    expect(screen.getByRole("button", { name: "Theme: Light" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });
});
