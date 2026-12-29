import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { LearnerLayout } from "@/layouts/LearnerLayout";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";

function renderLayout(emailVerified: boolean) {
  useAuthStore.setState({
    user: {
      id: "learner-1",
      email: "olu@learner.example",
      firstName: "Olu",
      lastName: "Ade",
      role: "LEARNER",
      emailVerified,
    },
    accessToken: "a",
    refreshToken: "r",
  });
  const router = createMemoryRouter([{ path: "*", element: <LearnerLayout /> }], {
    initialEntries: ["/learner"],
  });
  render(<RouterProvider router={router} />);
}

describe("LearnerLayout", () => {
  beforeEach(() => {
    resetAuthStore();
  });

  it("links to Mock exams and asks an unverified learner to verify", () => {
    renderLayout(false);

    expect(screen.getAllByRole("link", { name: "Mock exams" })[0]).toHaveAttribute(
      "href",
      "/learner/mock-exams",
    );
    expect(screen.getByText("Verify your email address")).toBeInTheDocument();
  });

  it("shows no prompt once verified", () => {
    renderLayout(true);

    expect(screen.queryByText("Verify your email address")).not.toBeInTheDocument();
  });
});
