import { render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { me } from "@/api/auth";
import { getUnreadContactEnquiryCount } from "@/api/contactEnquiries";
import type { AdminPermission } from "@/auth/adminPermissions";
import { SystemAdminLayout } from "@/layouts/SystemAdminLayout";
import { RequireAdminPermission } from "@/routes/RequireAdminPermission";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { useContactEnquiriesUnreadStore } from "@/stores/contactEnquiriesUnreadStore";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

vi.mock("@/api/auth", async (original) => ({
  ...(await original<typeof import("@/api/auth")>()),
  me: vi.fn(),
}));
vi.mock("@/api/contactEnquiries", async (original) => ({
  ...(await original<typeof import("@/api/contactEnquiries")>()),
  getUnreadContactEnquiryCount: vi.fn(),
}));

const page = (permission: AdminPermission, path: string, text: string) => ({
  element: <RequireAdminPermission permission={permission} />,
  children: [{ path, element: <p>{text}</p> }],
});

function renderAt(path: string, permissions: AdminPermission[]) {
  signInAsSystemAdmin(permissions);
  vi.mocked(me).mockResolvedValue({
    ...useAuthStore.getState().user!,
    adminPermissions: permissions,
  });
  const router = createMemoryRouter(
    [
      {
        path: "/admin",
        element: <SystemAdminLayout />,
        children: [
          {
            element: <RequireAdminPermission permission="DASHBOARD_VIEW" />,
            children: [{ index: true, element: <p>Dashboard page</p> }],
          },
          page("SCHOOL_VIEW", "schools", "Schools page"),
          page("PAYMENT_VIEW", "payments", "Payments page"),
          page("MOCK_EXAM_PACKAGE_VIEW", "mock-exams/packages", "Exam packages page"),
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const sidebarHrefs = () =>
  within(screen.getAllByRole("navigation")[0])
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"));

describe("SystemAdminLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuthStore();
    useContactEnquiriesUnreadStore.getState().reset();
    vi.mocked(getUnreadContactEnquiryCount).mockResolvedValue({ count: 3 });
  });

  it("lists only the pages the role includes, and doesn't fetch enquiries without permission", async () => {
    renderAt("/admin/schools", ["SCHOOL_VIEW", "PAYMENT_VIEW"]);

    expect(await screen.findByText("Schools page")).toBeInTheDocument();
    expect(sidebarHrefs()).toEqual(["/admin/schools", "/admin/payments"]);
    expect(getUnreadContactEnquiryCount).not.toHaveBeenCalled();
  });

  it("sends someone who can't open a page to the first one they can", async () => {
    const router = renderAt("/admin/payments", ["SCHOOL_VIEW"]);

    expect(await screen.findByText("Schools page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/admin/schools");
  });

  it("lists mock exam packages on their own only when Mock Exams can't be opened", async () => {
    renderAt("/admin", ["MOCK_EXAM_PACKAGE_VIEW"]);

    expect(await screen.findByText("Exam packages page")).toBeInTheDocument();
    expect(sidebarHrefs()).toEqual(["/admin/mock-exams/packages"]);
  });

  it("says so when the role includes no pages", async () => {
    renderAt("/admin", []);

    expect(await screen.findByText("No access yet")).toBeInTheDocument();
  });

  it("picks up a role that changed since the session was saved", async () => {
    signInAsSystemAdmin(["SCHOOL_VIEW", "ENQUIRY_VIEW"]);
    const router = renderAt("/admin/payments", ["PAYMENT_VIEW"]);
    expect(await screen.findByText("Payments page")).toBeInTheDocument();

    vi.mocked(me).mockResolvedValue({ ...useAuthStore.getState().user!, adminPermissions: [] });
    useAuthStore.setState({ user: { ...useAuthStore.getState().user!, id: "sysadmin-2" } });
    vi.mocked(me).mockResolvedValue({ ...useAuthStore.getState().user!, adminPermissions: [] });

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/payments"));
    expect(await screen.findByText("No access yet")).toBeInTheDocument();
  });

  it("loads the permissions of a session saved before roles existed", async () => {
    signInAsSystemAdmin([]);
    const saved = { ...useAuthStore.getState().user!, adminPermissions: undefined };
    vi.mocked(me).mockResolvedValue({ ...saved, adminPermissions: ["SCHOOL_VIEW"] });
    useAuthStore.setState({ user: saved });
    const router = createMemoryRouter(
      [
        {
          path: "/admin",
          element: <SystemAdminLayout />,
          children: [page("SCHOOL_VIEW", "schools", "Schools page")],
        },
      ],
      { initialEntries: ["/admin/schools"] },
    );
    render(<RouterProvider router={router} />);

    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(await screen.findByText("Schools page")).toBeInTheDocument();
  });
});
