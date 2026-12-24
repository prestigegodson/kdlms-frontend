import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as teachingApi from "@/api/teaching";
import type { CatalogItem } from "@/api/teaching";
import { TeachingCatalogPage } from "./TeachingCatalogPage";

vi.mock("@/api/teaching");

function item(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: "s1",
    kind: "SUBJECT",
    name: "Physics",
    status: "ACTIVE",
    createdAt: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

const LATIN = item({ id: "p1", name: "Latin", status: "PENDING" });

function page(content: CatalogItem[], totalPages = 1) {
  return { content, totalElements: content.length, totalPages, number: 0, size: 20 };
}

async function choose(name: string, action: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
}

async function openSuggestions() {
  vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([LATIN]));
  render(<TeachingCatalogPage />);
  await userEvent.click(screen.getByRole("tab", { name: "Suggestions" }));
}

describe("TeachingCatalogPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(teachingApi.listCatalogItems).mockResolvedValue(page([item()]));
  });

  it("lists by kind and status", async () => {
    render(<TeachingCatalogPage />);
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
    render(<TeachingCatalogPage />);

    await userEvent.click(screen.getByRole("button", { name: "Add subject" }));
    await userEvent.type(screen.getByLabelText("Name"), "Latin");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Couldn't save the name.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(teachingApi.addCatalogItem).toHaveBeenLastCalledWith("SUBJECT", "Latin");
    expect(teachingApi.listCatalogItems).toHaveBeenCalledTimes(2);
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
      exams: [{ id: "e1", name: "JAMB" }],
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

  it("steps back a page when the last item on it is retired", async () => {
    vi.mocked(teachingApi.listCatalogItems).mockImplementation((_kind, _status, index = 0) =>
      Promise.resolve({ ...page([item()], 2), number: index, totalElements: 21 }),
    );
    render(<TeachingCatalogPage />);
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
