import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "@/api/auth";
import { ApiError } from "@/api/client";
import * as learnersApi from "@/api/learners";
import { MockExamsSignupPage } from "@/features/mockExams/MockExamsSignupPage";
import { type AuthenticatedUser, resetAuthStore, useAuthStore } from "@/stores/authStore";

vi.mock("@/api/auth");
vi.mock("@/api/learners");

const LEARNER: AuthenticatedUser = {
  id: "learner-1",
  email: "olu@learner.example",
  firstName: "Olu",
  lastName: "Ade",
  role: "LEARNER",
  emailVerified: false,
};

function renderPage(state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: "/mock-exams/signup", element: <MockExamsSignupPage /> },
      { path: "/learner/mock-exams", element: <div>Learner mock exams</div> },
      { path: "/learner/mock-exams/m1", element: <div>Mock 1</div> },
    ],
    { initialEntries: [{ pathname: "/mock-exams/signup", state }] },
  );
  render(<RouterProvider router={router} />);
}

async function fillAndSubmit() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("First name"), "Olu");
  await user.type(screen.getByLabelText("Last name"), "Ade");
  await user.type(screen.getByLabelText("Email"), "olu@learner.example");
  await user.type(screen.getByLabelText("Password"), "LearnerPass123!");
  await user.click(screen.getByRole("button", { name: "Create account" }));
}

describe("MockExamsSignupPage", () => {
  beforeEach(() => {
    resetAuthStore();
    vi.clearAllMocks();
  });

  it("registers, signs in and lands on Mock exams", async () => {
    vi.mocked(learnersApi.registerLearner).mockResolvedValue({ userId: "learner-1" });
    vi.mocked(authApi.login).mockResolvedValue({
      accessToken: "a",
      refreshToken: "r",
      user: LEARNER,
    });

    renderPage();
    await fillAndSubmit();

    expect(await screen.findByText("Learner mock exams")).toBeInTheDocument();
    expect(learnersApi.registerLearner).toHaveBeenCalledWith({
      email: "olu@learner.example",
      password: "LearnerPass123!",
      firstName: "Olu",
      lastName: "Ade",
      captchaToken: null,
    });
    expect(authApi.login).toHaveBeenCalledWith("olu@learner.example", "LearnerPass123!", null);
  });

  it("returns to the mock the visitor came from", async () => {
    vi.mocked(learnersApi.registerLearner).mockResolvedValue({ userId: "learner-1" });
    vi.mocked(authApi.login).mockResolvedValue({
      accessToken: "a",
      refreshToken: "r",
      user: LEARNER,
    });

    renderPage({ from: { pathname: "/learner/mock-exams/m1", search: "" } });
    await fillAndSubmit();

    expect(await screen.findByText("Mock 1")).toBeInTheDocument();
  });

  it("shows the server's message when registration is refused", async () => {
    vi.mocked(learnersApi.registerLearner).mockRejectedValue(
      new ApiError(422, "An account with this email already exists."),
    );

    renderPage();
    await fillAndSubmit();

    expect(
      await screen.findByText("An account with this email already exists."),
    ).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it("sends a signed-in learner straight to their mock exams", () => {
    useAuthStore.setState({ user: LEARNER, accessToken: "a", refreshToken: "r" });

    renderPage();

    expect(screen.getByText("Learner mock exams")).toBeInTheDocument();
  });
});
