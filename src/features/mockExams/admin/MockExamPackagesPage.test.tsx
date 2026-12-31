import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import * as api from "@/api/mockExams";
import { MockExamPackagesPage } from "./MockExamPackagesPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

vi.mock("@/api/mockExams");

const WAEC = { id: "e1", name: "WAEC" };
const JAMB = { id: "e2", name: "JAMB" };
const OLD = { id: "e3", name: "NECO" };

const BUNDLE: api.MockExamPackage = {
  id: "p1",
  name: "Science",
  exams: [WAEC, OLD],
  prices: [{ currency: "NGN", billingCycle: "MONTHLY", amountMinor: 150_000 }],
  status: "ACTIVE",
};

function renderPage() {
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: "/", element: <MockExamPackagesPage /> }])}
    />,
  );
}

async function choose(action: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Actions for Science" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: action }));
}

function show(content: api.MockExamPackage[]) {
  vi.mocked(api.listMockExamPackages).mockResolvedValue({
    content,
    totalElements: content.length,
    totalPages: 1,
    number: 0,
    size: 20,
  });
}

describe("MockExamPackagesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listExams).mockResolvedValue([
      { ...WAEC, subjects: [], subjectsSet: false },
      { ...JAMB, subjects: [], subjectsSet: false },
    ]);
  });

  it("adds a package, sending only the prices that were filled in", async () => {
    show([]);
    vi.mocked(api.createMockExamPackage).mockResolvedValue(BUNDLE);
    renderPage();
    expect(await screen.findByText("No packages")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Add package" }));
    await userEvent.type(screen.getByLabelText("Name"), "Science");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Choose at least one exam.")).toBeInTheDocument();

    await userEvent.click(await screen.findByLabelText("WAEC"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter at least one price.")).toBeInTheDocument();
    expect(api.createMockExamPackage).not.toHaveBeenCalled();

    const yearly = screen.getByRole("group", { name: "Yearly price" });
    await userEvent.type(within(yearly).getByLabelText("NGN"), "1500.50");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.createMockExamPackage).toHaveBeenCalledWith({
      name: "Science",
      description: "",
      examIds: ["e1"],
      prices: [{ currency: "NGN", billingCycle: "ANNUAL", amountMinor: 150_050 }],
    });
  });

  it("keeps a retired exam when editing, and shows why a removal was refused", async () => {
    show([BUNDLE]);
    vi.mocked(api.editMockExamPackage).mockRejectedValue(
      new ApiError(422, "Learners are subscribed to this package."),
    );
    renderPage();
    await choose("Edit");

    expect(await screen.findByLabelText("NECO (retired)")).toBeChecked();
    await userEvent.click(screen.getByLabelText("WAEC"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Learners are subscribed to this package.")).toBeInTheDocument();
    expect(api.editMockExamPackage).toHaveBeenCalledWith("p1", {
      name: "Science",
      description: "",
      examIds: ["e3"],
      prices: BUNDLE.prices,
    });
  });

  it("retires after a confirmation", async () => {
    show([BUNDLE]);
    vi.mocked(api.retireMockExamPackage).mockResolvedValue(undefined);
    renderPage();
    await choose("Retire");
    expect(api.retireMockExamPackage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Retire" }));
    await waitFor(() => expect(api.retireMockExamPackage).toHaveBeenCalledWith("p1"));
  });

  it("shows a load failure", async () => {
    vi.mocked(api.listMockExamPackages).mockRejectedValue(new Error("x"));
    renderPage();
    expect(await screen.findByText("Failed to load the packages")).toBeInTheDocument();
  });
});
