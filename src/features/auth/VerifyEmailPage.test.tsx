import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "@/api/auth";
import { ApiError } from "@/api/client";
import { VerifyEmailPage } from "@/features/auth/VerifyEmailPage";
import { type AuthenticatedUser, resetAuthStore, useAuthStore } from "@/stores/authStore";

vi.mock("@/api/auth", async (importActual) => {
  const { VERIFICATION_SIGN_IN_REQUIRED } = await importActual<typeof import("@/api/auth")>();
  return { VERIFICATION_SIGN_IN_REQUIRED, confirmEmailVerification: vi.fn(), refresh: vi.fn() };
});

const LEARNER: AuthenticatedUser = {
  id: "learner-1",
  email: "olu@learner.example",
  firstName: "Olu",
  lastName: "Ade",
  role: "LEARNER",
  emailVerified: false,
};

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: "/verify-email", element: <VerifyEmailPage /> },
      { path: "/login", element: <div>Sign in page</div> },
      { path: "/learner/mock-exams", element: <div>Mock exams page</div> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("VerifyEmailPage", () => {
  beforeEach(() => {
    resetAuthStore();
    vi.clearAllMocks();
  });

  it("confirms the token and refreshes a signed-in tutor's session", async () => {
    useAuthStore.setState({
      user: {
        id: "user-1",
        email: "ada@creator.example",
        firstName: "Ada",
        lastName: "Lovelace",
        role: "CREATOR",
        emailVerified: false,
      },
      accessToken: "a",
      refreshToken: "r",
    });
    vi.mocked(authApi.confirmEmailVerification).mockResolvedValue();
    vi.mocked(authApi.refresh).mockResolvedValue({
      accessToken: "a2",
      refreshToken: "r2",
      user: {
        id: "user-1",
        email: "ada@creator.example",
        firstName: "Ada",
        lastName: "Lovelace",
        role: "CREATOR",
        emailVerified: true,
      },
    });

    renderAt("/verify-email?token=abc");

    expect(await screen.findByText("Your email address is verified. You're all set.")).toBeInTheDocument();
    expect(authApi.confirmEmailVerification).toHaveBeenCalledWith("abc", false);
    expect(useAuthStore.getState().user?.emailVerified).toBe(true);
  });

  it("confirms a learner's link with their session and continues to Mock exams", async () => {
    useAuthStore.setState({ user: LEARNER, accessToken: "a", refreshToken: "r" });
    vi.mocked(authApi.confirmEmailVerification).mockResolvedValue();
    vi.mocked(authApi.refresh).mockResolvedValue({
      accessToken: "a2",
      refreshToken: "r2",
      user: { ...LEARNER, emailVerified: true },
    });

    renderAt("/verify-email?token=abc");
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));

    expect(authApi.confirmEmailVerification).toHaveBeenCalledWith("abc", true);
    expect(screen.getByText("Mock exams page")).toBeInTheDocument();
  });

  it("sends a signed-out learner to sign in and remembers the link", async () => {
    const message = "Sign in to the account you created to finish verifying your email address.";
    vi.mocked(authApi.confirmEmailVerification).mockRejectedValue(
      new ApiError(403, message, {
        type: authApi.VERIFICATION_SIGN_IN_REQUIRED,
        title: "Sign in to verify",
        status: 403,
        detail: message,
      }),
    );

    const router = renderAt("/verify-email?token=abc");
    expect(await screen.findByText(message)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign in to finish verifying" }));

    expect(screen.getByText("Sign in page")).toBeInTheDocument();
    expect(router.state.location.state).toEqual({ from: { pathname: "/verify-email", search: "?token=abc" } });
  });

  it("explains an invalid or used link", async () => {
    vi.mocked(authApi.confirmEmailVerification).mockRejectedValue(
      new ApiError(422, "This verification link is invalid or has expired."),
    );

    renderAt("/verify-email?token=used");

    expect(await screen.findByText(/This verification link is invalid or has expired\./)).toBeInTheDocument();
  });

  it("rejects a link with no token without calling the API", async () => {
    renderAt("/verify-email");

    expect(await screen.findByText(/This verification link is incomplete\./)).toBeInTheDocument();
    expect(authApi.confirmEmailVerification).not.toHaveBeenCalled();
  });
});
