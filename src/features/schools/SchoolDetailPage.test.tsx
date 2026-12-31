import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schoolsApi from "@/api/schools";
import type { SchoolView } from "@/api/schools";
import * as subscriptionsApi from "@/api/subscriptions";
import * as usersApi from "@/api/users";
import type { SchoolUserView } from "@/api/users";
import { SchoolDetailPage } from "@/features/schools/SchoolDetailPage";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { formatInstant } from "@/utils/date";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

vi.mock("@/api/schools", async () => {
  const actual = await vi.importActual<typeof import("@/api/schools")>("@/api/schools");
  return {
    ...actual,
    getSchool: vi.fn(),
    activateSchool: vi.fn(),
    suspendSchool: vi.fn(),
    archiveSchool: vi.fn(),
    restoreSchool: vi.fn(),
  };
});

vi.mock("@/api/users", async () => {
  const actual = await vi.importActual<typeof import("@/api/users")>("@/api/users");
  return {
    ...actual,
    listSchoolAdmins: vi.fn(),
    resetUserPassword: vi.fn(),
    updateSchoolAdmin: vi.fn(),
    impersonate: vi.fn(),
  };
});

function renderDetailPage(school: SchoolView, admins: SchoolUserView[] = []) {
  vi.mocked(schoolsApi.getSchool).mockResolvedValue(school);
  vi.mocked(usersApi.listSchoolAdmins).mockResolvedValue({
    content: admins,
    totalElements: admins.length,
    totalPages: 1,
    number: 0,
    size: 20,
  });

  const router = createMemoryRouter(
    [
      { path: "/admin/schools/:schoolId", element: <SchoolDetailPage /> },
      { path: "/school", element: <div>School portal home</div> },
    ],
    { initialEntries: [`/admin/schools/${school.id}`] },
  );
  render(<RouterProvider router={router} />);
}

const BRANCH_ADMIN: SchoolUserView = {
  id: "user-1",
  email: "sam@bsa.example",
  firstName: "Sam",
  lastName: "Ade",
  role: "BRANCH_ADMIN",
  branchId: "branch-1",
  branchName: "Ikeja",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00Z",
};

const ACTIVE_SCHOOL_ADMIN: SchoolUserView = {
  id: "user-2",
  email: "grace@bsa.example",
  firstName: "Grace",
  lastName: "Adeyemi",
  role: "SCHOOL_ADMIN",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00Z",
  lastLoginAt: "2026-03-10T14:00:00Z",
};

const DISABLED_SCHOOL_ADMIN: SchoolUserView = {
  ...ACTIVE_SCHOOL_ADMIN,
  id: "user-3",
  email: "old-admin@bsa.example",
  status: "DISABLED",
};

const ARCHIVED_SCHOOL: SchoolView = {
  id: "school-1",
  name: "Bright Star Academy",
  code: "BSA",
  status: "ARCHIVED",
  freemium: false,
};

const ACTIVE_SCHOOL: SchoolView = {
  id: "school-1",
  name: "Bright Star Academy",
  code: "BSA",
  status: "ACTIVE",
  freemium: false,
};

describe("SchoolDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuthStore();
    signInAsSystemAdmin();
  });

  it("shows a School heading while loading, so the mobile app bar keeps a title and back chevron", () => {
    renderDetailPage(ACTIVE_SCHOOL);

    // Asserted synchronously, before the mocked getSchool() promise resolves -
    // this is the "loading" branch's PageHeader, not the loaded one.
    expect(screen.getByText("School")).toBeInTheDocument();
  });

  it("shows an admin with view-only permissions the school and its admins, and nothing they can't use", async () => {
    signInAsSystemAdmin(["SCHOOL_VIEW", "SCHOOL_USER_VIEW"]);
    const getSubscription = vi.spyOn(subscriptionsApi, "getCurrentSubscription");
    renderDetailPage(ACTIVE_SCHOOL, [ACTIVE_SCHOOL_ADMIN]);

    expect(await screen.findByText(ACTIVE_SCHOOL_ADMIN.email)).toBeInTheDocument();
    for (const name of [
      "Edit",
      "Suspend",
      "Archive",
      "Reset password",
      "Impersonate",
      "Create school admin",
    ]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("heading", { name: "Subscription" })).not.toBeInTheDocument();
    expect(getSubscription).not.toHaveBeenCalled();
  });

  it("doesn't ask for a school's admins without permission to see them", async () => {
    signInAsSystemAdmin(["SCHOOL_VIEW"]);
    renderDetailPage(ACTIVE_SCHOOL);

    expect(await screen.findByRole("heading", { name: "Profile" })).toBeInTheDocument();
    expect(usersApi.listSchoolAdmins).not.toHaveBeenCalled();
  });

  it("shows Restore, not Activate, for an archived school", async () => {
    renderDetailPage(ARCHIVED_SCHOOL);

    expect(await screen.findByRole("button", { name: "Restore" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activate" })).not.toBeInTheDocument();
  });

  it("does not archive until the confirmation dialog is confirmed", async () => {
    renderDetailPage(ACTIVE_SCHOOL);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Archive" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Archive this school\?/)).toBeInTheDocument();
    expect(schoolsApi.archiveSchool).not.toHaveBeenCalled();

    // Confirm button stays disabled until the school code is typed exactly.
    const dialogConfirm = within(dialog).getByRole("button", { name: "Archive" });
    await user.type(within(dialog).getByLabelText('Type "BSA" to confirm'), "BSA");
    await user.click(dialogConfirm);

    expect(schoolsApi.archiveSchool).toHaveBeenCalledWith("school-1");
  });

  it("cancelling the suspend dialog does not call suspendSchool", async () => {
    renderDetailPage(ACTIVE_SCHOOL);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Suspend" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Suspend this school\?/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(schoolsApi.suspendSchool).not.toHaveBeenCalled();
  });

  it("lists a school's admins", async () => {
    renderDetailPage(ACTIVE_SCHOOL, [BRANCH_ADMIN]);

    expect(await screen.findByText("sam@bsa.example")).toBeInTheDocument();
    expect(screen.getByText("Ikeja")).toBeInTheDocument();
  });

  it('shows a formatted last-login timestamp for an admin who has logged in, and "Never" for one who hasn\'t', async () => {
    renderDetailPage(ACTIVE_SCHOOL, [BRANCH_ADMIN, ACTIVE_SCHOOL_ADMIN]);

    const branchAdminRow = (await screen.findByText("sam@bsa.example")).closest("tr");
    const schoolAdminRow = screen.getByText("grace@bsa.example").closest("tr");
    expect(within(branchAdminRow!).getByText("Never")).toBeInTheDocument();
    expect(
      within(schoolAdminRow!).getByText(formatInstant(ACTIVE_SCHOOL_ADMIN.lastLoginAt)),
    ).toBeInTheDocument();
  });

  it("confirming a password reset reveals the new temporary password behind the collapsed toggle", async () => {
    vi.mocked(usersApi.resetUserPassword).mockResolvedValue({
      user: BRANCH_ADMIN,
      temporaryPassword: "fresh-temp-pass",
    });

    renderDetailPage(ACTIVE_SCHOOL, [BRANCH_ADMIN]);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Reset password" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Reset this admin's password\?/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Reset password" }));

    expect(usersApi.resetUserPassword).toHaveBeenCalledWith(ACTIVE_SCHOOL.id, BRANCH_ADMIN.id);
    expect(screen.queryByText("fresh-temp-pass")).not.toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: /Show credentials/ }));
    expect(await screen.findByText("fresh-temp-pass")).toBeInTheDocument();
  });

  it("offers Edit only for a SCHOOL_ADMIN row, never a BRANCH_ADMIN row", async () => {
    renderDetailPage(ACTIVE_SCHOOL, [BRANCH_ADMIN, ACTIVE_SCHOOL_ADMIN]);

    const branchAdminRow = (await screen.findByText("sam@bsa.example")).closest("tr");
    const schoolAdminRow = screen.getByText("grace@bsa.example").closest("tr");
    expect(within(branchAdminRow!).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(within(schoolAdminRow!).getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("edits a school admin's name and email and reloads the list", async () => {
    vi.mocked(usersApi.updateSchoolAdmin).mockResolvedValue({
      ...ACTIVE_SCHOOL_ADMIN,
      firstName: "Grace",
      lastName: "Okafor",
      email: "grace.new@bsa.example",
    });

    renderDetailPage(ACTIVE_SCHOOL, [ACTIVE_SCHOOL_ADMIN]);
    const user = userEvent.setup();

    const schoolAdminRow = (await screen.findByText("grace@bsa.example")).closest("tr");
    await user.click(within(schoolAdminRow!).getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit administrator")).toBeInTheDocument();

    const lastNameInput = within(dialog).getByLabelText("Last name");
    await user.clear(lastNameInput);
    await user.type(lastNameInput, "Okafor");
    const emailInput = within(dialog).getByLabelText("Email");
    await user.clear(emailInput);
    await user.type(emailInput, "grace.new@bsa.example");

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(usersApi.updateSchoolAdmin).toHaveBeenCalledWith(
      ACTIVE_SCHOOL.id,
      ACTIVE_SCHOOL_ADMIN.id,
      {
        firstName: "Grace",
        lastName: "Okafor",
        email: "grace.new@bsa.example",
        phone: undefined,
      },
    );
    // The list is reloaded after saving - listSchoolAdmins is called again beyond the initial load.
    expect(usersApi.listSchoolAdmins).toHaveBeenCalledTimes(2);
  });

  it("offers Impersonate only for an active SCHOOL_ADMIN, never a BRANCH_ADMIN or a disabled admin", async () => {
    renderDetailPage(ACTIVE_SCHOOL, [BRANCH_ADMIN, ACTIVE_SCHOOL_ADMIN, DISABLED_SCHOOL_ADMIN]);

    await screen.findByText("sam@bsa.example");
    expect(screen.getAllByRole("button", { name: "Impersonate" })).toHaveLength(1);
  });

  it("requires a 10+ character reason before impersonation can start", async () => {
    renderDetailPage(ACTIVE_SCHOOL, [ACTIVE_SCHOOL_ADMIN]);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Impersonate" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Start impersonating" });
    expect(confirm).toBeDisabled();

    await user.type(within(dialog).getByLabelText(/Reason/), "too short");
    expect(confirm).toBeDisabled();

    await user.type(within(dialog).getByLabelText(/Reason/), " - now long enough");
    expect(confirm).toBeEnabled();
    expect(usersApi.impersonate).not.toHaveBeenCalled();
  });

  it("starts impersonation, switches the session to the target admin, and lands on the school portal", async () => {
    vi.mocked(usersApi.impersonate).mockResolvedValue({
      accessToken: "impersonation-access",
      sessionId: "session-1",
      expiresAt: "2026-01-01T01:00:00Z",
      schoolName: ACTIVE_SCHOOL.name,
      user: { ...ACTIVE_SCHOOL_ADMIN, schoolId: ACTIVE_SCHOOL.id },
    });
    renderDetailPage(ACTIVE_SCHOOL, [ACTIVE_SCHOOL_ADMIN]);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Impersonate" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(
      within(dialog).getByLabelText(/Reason/),
      "Support ticket #4321 - checking a report bug",
    );
    await user.click(within(dialog).getByRole("button", { name: "Start impersonating" }));

    expect(usersApi.impersonate).toHaveBeenCalledWith(
      ACTIVE_SCHOOL.id,
      ACTIVE_SCHOOL_ADMIN.id,
      "Support ticket #4321 - checking a report bug",
    );
    expect(await screen.findByText("School portal home")).toBeInTheDocument();
    expect(useAuthStore.getState().user?.id).toBe(ACTIVE_SCHOOL_ADMIN.id);
    expect(useAuthStore.getState().impersonation?.sessionId).toBe("session-1");
  });
});
