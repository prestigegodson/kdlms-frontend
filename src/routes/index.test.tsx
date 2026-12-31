import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, RouterProvider } from "react-router";
import { routes } from "@/routes";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { resetFeatureStore } from "@/stores/featureStore";
import { resetStudentStore } from "@/stores/studentStore";
import { resetTeacherScopeStore } from "@/stores/teacherScopeStore";
import { resetWardStore } from "@/stores/wardStore";

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe("router", () => {
  beforeEach(() => {
    resetAuthStore();
    resetTeacherScopeStore();
    resetWardStore();
    resetStudentStore();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/api/v1/health")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                status: "UP",
                application: "kdlms",
                version: "0.0.1-SNAPSHOT",
                timestamp: new Date().toISOString(),
              }),
          });
        }
        if (url.includes("/api/v1/public/tutors/")) {
          return Promise.resolve({
            ok: false,
            status: 404,
            json: () => Promise.resolve({ status: 404, title: "Not Found" }),
          });
        }
        if (url.includes("/api/v1/auth/me")) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(useAuthStore.getState().user),
          });
        }
        // Anything else (e.g. the system-admin schools list) gets a benign empty page,
        // so pages that fetch on mount don't crash rendering in these routing tests.
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({ content: [], totalElements: 0, totalPages: 0, number: 0, size: 20 }),
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("still serves the Phase 0 connectivity check at /status", async () => {
    renderAt("/status");

    expect(await screen.findByText("KDLMS")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/is/i)).toBeInTheDocument());
  });

  it("redirects an unauthenticated visitor from / to /login", async () => {
    renderAt("/");

    expect(await screen.findByText("Sign in to KDLMS")).toBeInTheDocument();
  });

  it("redirects a signed-in system admin from / to their portal home", async () => {
    useAuthStore.setState({
      user: {
        id: "1",
        email: "admin@kdlms.com",
        firstName: "Sys",
        lastName: "Admin",
        role: "SYSTEM_ADMIN",
        adminPermissions: ["DASHBOARD_VIEW"],
      },
      accessToken: "access",
      refreshToken: "refresh",
    });

    renderAt("/");

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("sends a signed-in but still-flagged system admin from / to /set-password, not their portal home", async () => {
    useAuthStore.setState({
      user: {
        id: "1",
        email: "admin@kdlms.com",
        firstName: "Sys",
        lastName: "Admin",
        role: "SYSTEM_ADMIN",
        mustChangePassword: true,
      },
      accessToken: "access",
      refreshToken: "refresh",
    });

    renderAt("/");

    expect(await screen.findByRole("heading", { name: "Set your password" })).toBeInTheDocument();
  });

  it("renders a 404 page for an unknown route", async () => {
    renderAt("/this-page-does-not-exist");

    expect(await screen.findByText("Page not found")).toBeInTheDocument();
  });

  it("redirects pre-rename creator URLs to their tutor equivalents, keeping the query", async () => {
    const router = renderAt("/creators/signup?ref=old");

    await waitFor(() => expect(router.state.location.pathname).toBe("/tutors/signup"));
    expect(router.state.location.search).toBe("?ref=old");
  });

  it("keeps /tutors/signup on the signup route rather than reading it as a public profile handle", () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/tutors/signup"] });
    expect(router.state.matches.at(-1)?.route.path).toBe("tutors/signup");
  });

  it("serves the tutor directory at /tutors without signing in", async () => {
    renderAt("/tutors");
    expect(await screen.findByRole("heading", { name: "Find a tutor" })).toBeInTheDocument();
  });

  it("serves a tutor's public page at /tutors/:handle without signing in", async () => {
    renderAt("/tutors/ada-maths");
    expect(
      await screen.findByRole("heading", { name: "This page isn't available" }),
    ).toBeInTheDocument();
  });

  describe("as a TEACHER", () => {
    beforeEach(() => {
      useAuthStore.setState({
        user: {
          id: "teacher-1",
          email: "teacher@school.example",
          firstName: "Tara",
          lastName: "T",
          role: "TEACHER",
          schoolId: "school-1",
          branchId: "branch-1",
        },
        accessToken: "access",
        refreshToken: "refresh",
      });
    });

    it("hides Sessions & Terms and Teachers from the sidebar, redirecting the sessions route to the dashboard", async () => {
      renderAt("/school/academics/sessions");

      expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
      expect(screen.queryByText("Sessions & Terms")).not.toBeInTheDocument();
      expect(screen.queryByText("Teachers")).not.toBeInTheDocument();
      expect(screen.queryByText("Branches")).not.toBeInTheDocument();
    });

    it("hides Fees & Bills from the sidebar, redirecting the billing route to the dashboard - TEACHER has no billing access at all", async () => {
      renderAt("/school/billing");

      expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
      expect(screen.queryByText("Fees & Bills")).not.toBeInTheDocument();
    });

    it("hides Attendance from the sidebar until capabilities load, then shows it only for a class teacher", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (url.includes("/api/v1/me/capabilities")) {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: () =>
                Promise.resolve({
                  isClassTeacher: true,
                  classTeacherClassIds: ["c1"],
                  subjectTeacherClassIds: [],
                }),
            });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                content: [],
                totalElements: 0,
                totalPages: 0,
                number: 0,
                size: 20,
              }),
          });
        }),
      );

      renderAt("/school");

      // Two occurrences once loaded: the sidebar link and MobileTabBar's own
      // copy (Attendance is TEACHER-primary - see SchoolLayout.tsx). Both are
      // always in the DOM; only CSS (untested here) picks one per viewport.
      expect(await screen.findAllByText("Attendance")).toHaveLength(2);
    });

    it("never shows Attendance for a subject-teacher-only account", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (url.includes("/api/v1/me/capabilities")) {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: () =>
                Promise.resolve({
                  isClassTeacher: false,
                  classTeacherClassIds: [],
                  subjectTeacherClassIds: ["c2"],
                }),
            });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                content: [],
                totalElements: 0,
                totalPages: 0,
                number: 0,
                size: 20,
              }),
          });
        }),
      );

      renderAt("/school");

      await screen.findByRole("heading", { name: "Dashboard" });
      expect(screen.queryByText("Attendance")).not.toBeInTheDocument();
    });
  });

  describe("as a BRANCH_ADMIN", () => {
    beforeEach(() => {
      useAuthStore.setState({
        user: {
          id: "branch-admin-1",
          email: "branch-admin@school.example",
          firstName: "Bea",
          lastName: "Admin",
          role: "BRANCH_ADMIN",
          schoolId: "school-1",
          branchId: "branch-1",
        },
        accessToken: "access",
        refreshToken: "refresh",
      });
    });

    it("hides Administrators from the sidebar, redirecting the administrators route to the dashboard", async () => {
      renderAt("/school/administrators");

      expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
      expect(screen.queryByText("Administrators")).not.toBeInTheDocument();
    });
  });

  describe("as a GUARDIAN", () => {
    beforeEach(() => {
      useAuthStore.setState({
        user: {
          id: "guardian-1",
          email: "guardian@example.com",
          firstName: "Gina",
          lastName: "G",
          role: "GUARDIAN",
          schoolId: "school-1",
        },
        accessToken: "access",
        refreshToken: "refresh",
      });
      // The generic catch-all stub returns a Page-shaped body, but
      // GET /api/v1/me/wards returns a bare array - override it so
      // WardsPage doesn't crash trying to .map() over a Page object.
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (url.includes("/api/v1/me/wards")) {
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                content: [],
                totalElements: 0,
                totalPages: 0,
                number: 0,
                size: 20,
              }),
          });
        }),
      );
    });

    it("shows the guardian nav and lands on My Wards", async () => {
      renderAt("/guardian");

      expect(await screen.findByRole("heading", { name: "My Wards" })).toBeInTheDocument();
      // Two occurrences each: the sidebar/drawer link and MobileTabBar's own
      // copy - every guardian nav item is tab-primary (see GuardianLayout.tsx).
      expect(screen.getAllByText("Results")).toHaveLength(2);
      expect(screen.getAllByText("Attendance")).toHaveLength(2);
    });

    it("is redirected away from /school to its own portal home", async () => {
      renderAt("/school");

      expect(await screen.findByRole("heading", { name: "My Wards" })).toBeInTheDocument();
    });

    it("shows the Bills nav item (tab bar) and Payments (overflow) once billing is entitled", async () => {
      // The feature store is a module-level singleton that caches its fetch across tests
      // (fetchIfNeeded is a no-op once "loaded") - reset it so this test's own billing:true
      // stub is actually consulted rather than an earlier test's cached answer.
      resetFeatureStore();
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (url.includes("/api/v1/me/wards")) {
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) });
          }
          if (url.includes("/api/v1/me/features")) {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: () =>
                Promise.resolve({
                  communication: false,
                  timetable: false,
                  lessonNotes: false,
                  aiLessonNotes: false,
                  takeHomeQuiz: false,
                  billing: true,
                }),
            });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                content: [],
                totalElements: 0,
                totalPages: 0,
                number: 0,
                size: 20,
              }),
          });
        }),
      );

      renderAt("/guardian");

      expect(await screen.findByRole("heading", { name: "My Wards" })).toBeInTheDocument();
      // Bills is a GUARDIAN `primary`, so it reaches both the sidebar and MobileTabBar - in
      // Attendance's old tab-bar seat; Payments is overflow-only, so it's in the sidebar alone.
      await waitFor(() => expect(screen.getAllByText("Bills")).toHaveLength(2));
      expect(screen.getAllByText("Payments")).toHaveLength(1);
    });
  });

  describe("as a STUDENT", () => {
    beforeEach(() => {
      useAuthStore.setState({
        user: {
          id: "student-1",
          email: "grace-kdl24001",
          firstName: "Grace",
          lastName: "Ward",
          role: "STUDENT",
          schoolId: "school-1",
          branchId: "branch-1",
        },
        accessToken: "access",
        refreshToken: "refresh",
      });
      // The generic catch-all stub returns a Page-shaped body, but
      // GET /api/v1/me/student and /api/v1/me/terms return their own bare shapes -
      // override both so StudentDashboardPage doesn't crash rendering them.
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (url.includes("/api/v1/me/student")) {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: () =>
                Promise.resolve({
                  studentId: "student-1",
                  fullName: "Grace Ward",
                  admissionNumber: "KDL/24/001",
                  gender: "FEMALE",
                  hasPhoto: false,
                  classId: "class-1",
                  className: "Primary 1",
                  levelName: "Primary",
                  sessionId: "session-1",
                  sessionName: "2026/2027",
                  currentTermId: "term-1",
                  currentTermName: "First Term",
                  branchId: "branch-1",
                  schoolId: "school-1",
                  schoolName: "Portal School",
                }),
            });
          }
          if (url.includes("/api/v1/me/terms")) {
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                content: [],
                totalElements: 0,
                totalPages: 0,
                number: 0,
                size: 20,
              }),
          });
        }),
      );
    });

    it("shows the student nav and lands on Home", async () => {
      renderAt("/student");

      expect(await screen.findByRole("heading", { name: "Grace Ward" })).toBeInTheDocument();
      // A student never reads their own results - there is no Results destination at all.
      expect(screen.queryByText("Results")).not.toBeInTheDocument();
    });

    it("is redirected away from /school to its own portal home", async () => {
      renderAt("/school");

      expect(await screen.findByRole("heading", { name: "Grace Ward" })).toBeInTheDocument();
    });

    it("is redirected away from /guardian to its own portal home", async () => {
      renderAt("/guardian");

      expect(await screen.findByRole("heading", { name: "Grace Ward" })).toBeInTheDocument();
    });

    it("sends a still-flagged student to /set-password, not the student portal", async () => {
      useAuthStore.setState({
        user: {
          id: "student-1",
          email: "grace-kdl24001",
          firstName: "Grace",
          lastName: "Ward",
          role: "STUDENT",
          schoolId: "school-1",
          branchId: "branch-1",
          mustChangePassword: true,
        },
        accessToken: "access",
        refreshToken: "refresh",
      });

      renderAt("/student");

      expect(await screen.findByRole("heading", { name: "Set your password" })).toBeInTheDocument();
    });
  });
  describe("as a LEARNER", () => {
    beforeEach(() => {
      useAuthStore.setState({
        user: {
          id: "learner-1",
          email: "lin@learner.example",
          firstName: "Lin",
          lastName: "Learner",
          role: "LEARNER",
        },
        accessToken: "access",
        refreshToken: "refresh",
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve([]) })),
      );
    });

    it("lands on My classes", async () => {
      renderAt("/learner");

      expect(await screen.findByRole("heading", { name: "My classes" })).toBeInTheDocument();
      expect(await screen.findByText("No classes yet")).toBeInTheDocument();
    });

    it("is redirected away from /tutor to its own portal home", async () => {
      renderAt("/tutor");

      expect(await screen.findByRole("heading", { name: "My classes" })).toBeInTheDocument();
    });
  });
});
