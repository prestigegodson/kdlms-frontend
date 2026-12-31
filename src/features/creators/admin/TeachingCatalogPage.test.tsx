import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as filesApi from "@/api/files";
import * as teachingApi from "@/api/teaching";
import type { CatalogItem } from "@/api/teaching";
import { TeachingCatalogPage } from "./TeachingCatalogPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

vi.mock("@/api/teaching");
vi.mock("@/api/files");

function item(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: "s1",
    kind: "SUBJECT",
    name: "Physics",
    status: "ACTIVE",
    createdAt: "2026-12-01T10:00:00Z",
    subjects: [],
    ...overrides,
  };
}

const LATIN = item({ id: "p1", name: "Latin", status: "PENDING" });

function page(content: CatalogItem[], totalPages = 1) {
  return { content, totalElements: content.length, totalPages, number: 0, size: 20 };
}

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: "/admin/teaching-catalog", element: <TeachingCatalogPage /> },
      { path: "*", element: null },
    ],
    { initialEntries: ["/admin/teaching-catalog"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

async function choose(name: string, action: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
}

async function openSuggestions() {
  vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([LATIN]));
  renderPage();
  await userEvent.click(screen.getByRole("tab", { name: "Suggestions" }));
}

describe("TeachingCatalogPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([item()]));
  });

  it("lists by kind and status", async () => {
    renderPage();
    expect(await screen.findByText("Physics")).toBeInTheDocument();
    expect(teachingApi.listCatalogItems).toHaveBeenLastCalledWith("SUBJECT", "ACTIVE", 0, 20);

    await userEvent.click(screen.getByRole("tab", { name: "Exams" }));
    await userEvent.selectOptions(screen.getByLabelText("Status"), "Retired");
    expect(teachingApi.listCatalogItems).toHaveBeenLastCalledWith("EXAM", "RETIRED", 0, 20);

    await userEvent.click(screen.getByRole("tab", { name: "Suggestions" }));
    expect(teachingApi.listCatalogItems).toHaveBeenLastCalledWith(null, "PENDING", 0, 20);
  });

  it("adds a subject, showing why a name is refused", async () => {
    vi.mocked(teachingApi.addCatalogItem).mockRejectedValueOnce({}).mockResolvedValue(item());
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Add subject" }));
    await userEvent.type(screen.getByLabelText("Name"), "Latin");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Couldn't save the name.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(teachingApi.addCatalogItem).toHaveBeenLastCalledWith("SUBJECT", "Latin");
    expect(teachingApi.listCatalogItems).toHaveBeenCalledTimes(2);
  });

  it("opens the topics of an exam with subjects set", async () => {
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(
      page([
        item({
          id: "e1",
          kind: "EXAM",
          name: "JAMB",
          subjects: [{ id: "s1", name: "Physics", status: "ACTIVE", optional: false }],
        }),
      ]),
    );
    const router = renderPage();
    await choose("JAMB", "Topics");
    expect(router.state.location.pathname).toBe("/admin/teaching-catalog/e1/topics");
  });

  it.each([
    ["a subject", item()],
    ["an exam without subjects", item({ kind: "EXAM" })],
    [
      "an exam whose subjects are retired",
      item({
        kind: "EXAM",
        subjects: [{ id: "s9", name: "Latin", status: "RETIRED", optional: false }],
      }),
    ],
    ["a retired exam", item({ kind: "EXAM", status: "RETIRED" })],
    ["a suggestion", item({ status: "PENDING" })],
  ])("offers no topics for %s", async (_what, other) => {
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([other]));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Actions for Physics" }));
    expect(screen.getByRole("menuitem", { name: "Rename" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Topics" })).not.toBeInTheDocument();
  });

  it("sets an exam's logo", async () => {
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(
      page([item({ id: "e1", kind: "EXAM", name: "JAMB" })]),
    );
    vi.mocked(filesApi.uploadFile).mockResolvedValue({ fileId: "f1" } as never);
    vi.mocked(filesApi.downloadFile).mockResolvedValue(new Blob());
    vi.mocked(teachingApi.setExamLogo).mockResolvedValue(item());
    renderPage();
    await choose("JAMB", "Set logo");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    const input = screen.getByRole("dialog").querySelector<HTMLInputElement>("input[type=file]");
    await userEvent.upload(input!, new File(["x"], "logo.png", { type: "image/png" }));
    await screen.findByRole("button", { name: "Replace" });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(teachingApi.setExamLogo).toHaveBeenCalledWith("e1", "f1");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("removes an exam's logo", async () => {
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(
      page([item({ id: "e1", kind: "EXAM", name: "JAMB", logoFileId: "f1" })]),
    );
    vi.mocked(filesApi.downloadFile).mockResolvedValue(new Blob());
    vi.mocked(teachingApi.setExamLogo).mockResolvedValue(item());
    renderPage();
    await choose("JAMB", "Set logo");
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(teachingApi.setExamLogo).toHaveBeenCalledWith("e1", null);
  });

  it("approves a suggestion", async () => {
    await openSuggestions();
    await choose("Latin", "Approve");
    expect(teachingApi.approveSuggestion).toHaveBeenCalledWith("p1");
    await waitFor(() => expect(teachingApi.listCatalogItems).toHaveBeenCalledTimes(3));
  });

  it("rejects a suggestion only after confirming", async () => {
    await openSuggestions();
    await choose("Latin", "Reject");
    expect(teachingApi.rejectSuggestion).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Reject" }),
    );
    expect(teachingApi.rejectSuggestion).toHaveBeenCalledWith("p1");
  });

  it("merges a suggestion into an active item of the same kind", async () => {
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [{ id: "s1", name: "Physics" }],
      exams: [{ id: "e1", name: "JAMB", subjectIds: [], compulsorySubjectIds: [] }],
      countries: [],
    });
    await openSuggestions();
    await choose("Latin", "Merge");

    await screen.findByRole("option", { name: "Physics" });
    expect(screen.queryByRole("option", { name: "JAMB" })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Merge into"), "Physics");
    await userEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(teachingApi.mergeSuggestion).toHaveBeenCalledWith("p1", "s1");
  });

  it("sets the subjects an exam covers, keeping a retired one", async () => {
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [
        { id: "s1", name: "Physics" },
        { id: "s2", name: "French" },
      ],
      exams: [],
      countries: [],
    });
    const jamb = item({
      id: "e1",
      kind: "EXAM",
      name: "JAMB",
      subjects: [
        { id: "s1", name: "Physics", status: "ACTIVE", optional: true },
        { id: "s9", name: "Latin", status: "RETIRED", optional: false },
      ],
    });
    const ielts = item({ id: "e2", kind: "EXAM", name: "IELTS" });
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([jamb, ielts]));
    vi.mocked(teachingApi.setExamSubjects).mockRejectedValueOnce({}).mockResolvedValue(jamb);
    renderPage();
    await userEvent.click(screen.getByRole("tab", { name: "Exams" }));
    expect(await screen.findByText("Any subject")).toBeInTheDocument();
    expect(screen.getByText("2 (1 optional)")).toBeInTheDocument();

    await choose("JAMB", "Set subjects");
    expect(await screen.findByRole("checkbox", { name: "Physics" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Latin ?Retired$/ })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "Physics" }));
    expect(screen.queryByRole("checkbox", { name: "Physics is optional" })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: "Physics" }));
    expect(screen.getByRole("checkbox", { name: "Physics is optional" })).not.toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "French" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "French is optional" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Couldn't save the subjects.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(teachingApi.setExamSubjects).toHaveBeenLastCalledWith("e1", [
      { id: "s9", optional: false },
      { id: "s1", optional: false },
      { id: "s2", optional: true },
    ]);
  });

  it("searches an exam's subjects, keeping the ticked ones it hides", async () => {
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [
        { id: "s1", name: "Physics" },
        { id: "s2", name: "French" },
      ],
      exams: [],
      countries: [],
    });
    const jamb = item({
      id: "e1",
      kind: "EXAM",
      name: "JAMB",
      subjects: [{ id: "s1", name: "Physics", status: "ACTIVE", optional: true }],
    });
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([jamb]));
    vi.mocked(teachingApi.setExamSubjects).mockResolvedValue(jamb);
    renderPage();
    await userEvent.click(screen.getByRole("tab", { name: "Exams" }));
    await choose("JAMB", "Set subjects");

    const search = await screen.findByRole("searchbox", { name: "Search subjects" });
    await userEvent.type(search, "zzz");
    expect(await screen.findByText("No matching subjects.")).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "FREN{Enter}");
    expect(teachingApi.setExamSubjects).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("checkbox", { name: "French" }));
    expect(screen.queryByRole("checkbox", { name: "Physics" })).not.toBeInTheDocument();
    expect(screen.getByText("2 selected")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(teachingApi.setExamSubjects).toHaveBeenCalledWith("e1", [
      { id: "s1", optional: true },
      { id: "s2", optional: false },
    ]);
  });

  it("shows only an exam's selected subjects when their count is clicked", async () => {
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [
        { id: "s1", name: "Physics" },
        { id: "s2", name: "French" },
      ],
      exams: [],
      countries: [],
    });
    const jamb = item({
      id: "e1",
      kind: "EXAM",
      name: "JAMB",
      subjects: [
        { id: "s1", name: "Physics", status: "ACTIVE", optional: true },
        { id: "s9", name: "Latin", status: "RETIRED", optional: false },
      ],
    });
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([jamb]));
    renderPage();
    await userEvent.click(screen.getByRole("tab", { name: "Exams" }));
    await choose("JAMB", "Set subjects");

    await userEvent.click(await screen.findByRole("button", { name: "2 selected" }));
    expect(screen.getByRole("checkbox", { name: "Physics" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Latin ?Retired$/ })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "French" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "2 selected" }));
    expect(screen.getByRole("checkbox", { name: "French" })).not.toBeChecked();

    await userEvent.click(screen.getByRole("button", { name: "2 selected" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Physics" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /^Latin ?Retired$/ }));
    expect(within(screen.getByRole("dialog")).getByText("Any subject")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "French" })).toBeInTheDocument();
  });

  it("steps back a page when the last item on it is retired", async () => {
    vi.mocked(teachingApi.listCatalogItems).mockImplementation((_kind, _status, index = 0) =>
      Promise.resolve({ ...page([item()], 2), number: index, totalElements: 21 }),
    );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /next/i }));
    await waitFor(() =>
      expect(teachingApi.listCatalogItems).toHaveBeenLastCalledWith("SUBJECT", "ACTIVE", 1, 20),
    );
    await choose("Physics", "Retire");
    await userEvent.click(screen.getByRole("button", { name: "Retire" }));
    await waitFor(() =>
      expect(teachingApi.listCatalogItems).toHaveBeenLastCalledWith("SUBJECT", "ACTIVE", 0, 20),
    );
  });
});
