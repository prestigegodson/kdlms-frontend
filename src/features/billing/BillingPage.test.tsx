import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BillingPage } from "@/features/billing/BillingPage";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { useFeatureStore } from "@/stores/featureStore";

vi.mock("@/features/billing/pages/BillsTab", () => ({ BillsTab: () => <p>Bills content</p> }));
vi.mock("@/features/billing/pages/FeesTab", () => ({ FeesTab: () => <p>Fees content</p> }));
vi.mock("@/features/billing/pages/SettingsTab", () => ({
  SettingsTab: () => <p>Settings content</p>,
}));

function open(role: "SCHOOL_ADMIN" | "BRANCH_ADMIN", url: string) {
  resetAuthStore();
  useAuthStore.setState({ user: { id: "1", email: "a@b.c", firstName: "A", lastName: "B", role } });
  useFeatureStore.setState({ billing: true, status: "loaded" });
  render(
    <MemoryRouter initialEntries={[url]}>
      <BillingPage />
    </MemoryRouter>,
  );
}

describe("BillingPage tabs", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens the tab in the URL, and switches tabs", async () => {
    open("SCHOOL_ADMIN", "/school/billing?tab=settings");
    expect(screen.getByText("Settings content")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Fees" }));
    expect(screen.getByText("Fees content")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Fees" })).toHaveAttribute("aria-selected", "true");
  });

  it.each(["", "?tab=settings", "?tab=nonsense"])(
    "falls back to Bills for a branch admin at %j",
    (query) => {
      open("BRANCH_ADMIN", `/school/billing${query}`);
      expect(screen.getByText("Bills content")).toBeInTheDocument();
      expect(screen.queryByRole("tab", { name: "Settings" })).not.toBeInTheDocument();
    },
  );
});
