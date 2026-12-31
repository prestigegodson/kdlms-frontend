import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/api/newsletters";
import { newsletter } from "./fixtures";
import { NewslettersPage } from "./NewslettersPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

vi.mock("@/api/newsletters");

function page(content: api.NewsletterSummaryView[]) {
  return { content, totalElements: content.length, totalPages: 1, number: 0, size: 20 };
}

function renderPage() {
  render(
    <MemoryRouter>
      <NewslettersPage scope="platform" />
    </MemoryRouter>,
  );
}

describe("NewslettersPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists newsletters with their status and delivery numbers", async () => {
    vi.mocked(api.listNewsletters).mockResolvedValue(
      page([
        newsletter({ id: "n1", subject: "Draft one" }),
        newsletter({
          id: "n2",
          subject: "Sent one",
          status: "SENT",
          startedAt: "2026-10-02T09:00:00Z",
          recipientCount: 10,
          sentCount: 9,
          failedCount: 1,
        }),
      ]),
    );
    renderPage();

    expect(await screen.findByText("Draft one")).toBeInTheDocument();
    expect(screen.getByText("Sent one")).toBeInTheDocument();
    expect(screen.getByText("9 / 10")).toBeInTheDocument();
    expect(screen.getByText("(1 failed)")).toBeInTheDocument();
    expect(api.listNewsletters).toHaveBeenCalledWith("platform", "", 0, 20);
  });

  it("keeps a school admin inside their own school's newsletters", async () => {
    vi.mocked(api.listNewsletters).mockResolvedValue(page([]));
    render(
      <MemoryRouter>
        <NewslettersPage scope="school" />
      </MemoryRouter>,
    );

    expect(await screen.findByText("No newsletters")).toBeInTheDocument();
    expect(api.listNewsletters).toHaveBeenCalledWith("school", "", 0, 20);
    expect(screen.getByRole("link", { name: "Unsubscribed" })).toHaveAttribute(
      "href",
      "/school/newsletters/unsubscribed",
    );
  });

  it("filters by status", async () => {
    vi.mocked(api.listNewsletters).mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText("No newsletters")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Scheduled" }));

    expect(api.listNewsletters).toHaveBeenLastCalledWith("platform", "SCHEDULED", 0, 20);
  });
});
