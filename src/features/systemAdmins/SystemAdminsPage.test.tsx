import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/api/systemAdmins";
import type { AdminPermissionView, AdminRoleView, SystemAdminView } from "@/api/systemAdmins";
import { SystemAdminsPage } from "@/features/systemAdmins/SystemAdminsPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

vi.mock("@/api/systemAdmins");

const ADA: SystemAdminView = {
  id: "admin-2",
  email: "ada@kdlms.example",
  firstName: "Ada",
  lastName: "Obi",
  phone: null,
  roleId: "role-support",
  roleName: "Support",
  status: "ACTIVE",
  passwordSet: false,
  lastLoginAt: null,
};
const ME: SystemAdminView = {
  ...ADA,
  id: "sysadmin-1",
  email: "root@kdlms.com",
  firstName: "Root",
  lastName: "Admin",
  roleId: "role-super",
  roleName: "Super Admin",
  passwordSet: true,
};

const SUPER: AdminRoleView = {
  id: "role-super",
  name: "Super Admin",
  description: null,
  superAdmin: true,
  permissions: [],
  adminCount: 1,
};
const SUPPORT: AdminRoleView = {
  id: "role-support",
  name: "Support",
  description: "Helps schools",
  superAdmin: false,
  permissions: ["SCHOOL_VIEW"],
  adminCount: 1,
};

const PERMISSIONS: AdminPermissionView[] = [
  { permission: "SCHOOL_VIEW", area: "Schools", label: "View schools", requires: null },
  {
    permission: "SCHOOL_USER_VIEW",
    area: "School admins",
    label: "View a school's admins",
    requires: "SCHOOL_VIEW",
  },
  {
    permission: "USER_IMPERSONATE",
    area: "School admins",
    label: "Log in as a school admin",
    requires: "SCHOOL_USER_VIEW",
  },
  { permission: "ADMIN_VIEW", area: "System admins", label: "View admins", requires: null },
  {
    permission: "ADMIN_MANAGE",
    area: "System admins",
    label: "Manage admins",
    requires: "ADMIN_VIEW",
  },
];

function renderPage() {
  render(
    <MemoryRouter>
      <SystemAdminsPage />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

describe("SystemAdminsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInAsSystemAdmin();
    vi.mocked(api.listSystemAdmins).mockResolvedValue({
      content: [ADA, ME],
      totalElements: 2,
      totalPages: 1,
      number: 0,
      size: 20,
    });
    vi.mocked(api.listAdminRoles).mockResolvedValue([SUPER, SUPPORT]);
    vi.mocked(api.listAdminPermissions).mockResolvedValue(PERMISSIONS);
  });

  it("adds an admin with a role", async () => {
    vi.mocked(api.createSystemAdmin).mockResolvedValue(ADA);
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: "Add system admin" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("First name"), "Ada");
    await user.type(within(dialog).getByLabelText("Last name"), "Obi");
    await user.type(within(dialog).getByLabelText("Email"), "ada@kdlms.example");
    await within(dialog).findByRole("option", { name: "Support" });
    await user.selectOptions(within(dialog).getByLabelText("Role"), "Support");
    await user.click(within(dialog).getByRole("button", { name: "Add system admin" }));

    expect(api.createSystemAdmin).toHaveBeenCalledWith({
      firstName: "Ada",
      lastName: "Obi",
      email: "ada@kdlms.example",
      phone: undefined,
      roleId: "role-support",
    });
    expect(await screen.findByText(/was added and emailed a link/)).toBeInTheDocument();
  });

  it("marks someone who hasn't set a password as invited, and sends the link again", async () => {
    vi.mocked(api.sendSystemAdminPasswordLink).mockResolvedValue();
    const user = renderPage();

    expect(await screen.findByText("Invited")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Actions for Ada Obi" }));
    await user.click(screen.getByRole("menuitem", { name: "Send link again" }));
    await user.click(await screen.findByRole("button", { name: "Send link" }));

    expect(api.sendSystemAdminPasswordLink).toHaveBeenCalledWith("admin-2");
  });

  it("doesn't offer to disable yourself or change your own role", async () => {
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: "Actions for Root Admin" }));
    expect(screen.queryByRole("menuitem", { name: "Disable" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(within(await screen.findByRole("dialog")).getByLabelText("Role")).toBeDisabled();
  });

  it("shows a view-only admin both tabs with nothing to change", async () => {
    signInAsSystemAdmin(["ADMIN_VIEW"]);
    const user = renderPage();

    expect(await screen.findByText("ada@kdlms.example")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add|Actions/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Roles" }));
    await user.click(await screen.findByRole("button", { name: "Actions for Support" }));
    await user.click(screen.getByRole("menuitem", { name: "View" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("View schools")).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  });

  it("ticks what a permission needs, unticks what depends on it, and warns about full access", async () => {
    vi.mocked(api.createAdminRole).mockResolvedValue(SUPPORT);
    const user = renderPage();
    await user.click(screen.getByRole("tab", { name: "Roles" }));
    await user.click(await screen.findByRole("button", { name: "Add role" }));
    const dialog = within(await screen.findByRole("dialog"));

    await user.click(dialog.getByLabelText("Log in as a school admin"));
    expect(dialog.getByLabelText("View a school's admins")).toBeChecked();
    expect(dialog.getByLabelText("View schools")).toBeChecked();

    await user.click(dialog.getByLabelText("View a school's admins"));
    expect(dialog.getByLabelText("Log in as a school admin")).not.toBeChecked();
    expect(dialog.getByText(/Same as full access/)).toBeInTheDocument();

    await user.type(dialog.getByLabelText("Name"), "Viewer");
    await user.click(dialog.getByRole("button", { name: "Add role" }));
    expect(api.createAdminRole).toHaveBeenCalledWith({
      name: "Viewer",
      description: undefined,
      permissions: ["SCHOOL_VIEW"],
    });
  });

  it("leaves Super Admin alone and won't delete a role in use", async () => {
    const user = renderPage();
    await user.click(screen.getByRole("tab", { name: "Roles" }));

    await user.click(await screen.findByRole("button", { name: "Actions for Support" }));
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Actions for Super Admin" }),
    ).not.toBeInTheDocument();
  });
});
