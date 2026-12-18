import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { BillingHelpMenu } from "@/features/billing/components/BillingHelpModal";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { resetFeatureStore, useFeatureStore } from "@/stores/featureStore";

function signIn(role: "SCHOOL_ADMIN" | "BRANCH_ADMIN") {
  resetAuthStore();
  resetFeatureStore();
  useAuthStore.setState({
    user: {
      id: "user-1",
      email: "admin@school.example",
      firstName: "A",
      lastName: "B",
      role,
      schoolId: "school-1",
      branchId: "branch-1",
    },
    accessToken: "access",
    refreshToken: "refresh",
  });
  useFeatureStore.setState({ billing: true, status: "loaded" });
}

async function openTopic(title: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /help/i }));
  await user.click(screen.getByRole("menuitem", { name: title }));
  return screen.getByRole("dialog");
}

describe("BillingHelpMenu", () => {
  beforeEach(() => signIn("SCHOOL_ADMIN"));

  it("lists every topic for a school admin and opens the guide at the picked one", async () => {
    render(<BillingHelpMenu />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /help/i }));
    expect(
      screen.getByRole("menuitem", { name: "Settings: currency and bank details" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Overpayments and credit" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Overpayments and credit" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Overpayments and credit" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(
      within(dialog).getByRole("button", { name: "Bills: checking and publishing" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("hides school-admin-only help from a branch admin", async () => {
    signIn("BRANCH_ADMIN");
    render(<BillingHelpMenu />);
    const dialog = await openTopic("Fees: what the school charges for");

    expect(
      within(dialog).queryByText("Settings: currency and bank details"),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByText(/Only the school admin can add or change fees/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText("Add fee")).not.toBeInTheDocument();
  });
});
