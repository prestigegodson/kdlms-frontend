import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as virtualClassesApi from "@/api/virtualClasses";
import type { VirtualClass } from "@/api/virtualClasses";
import { CreatorClassesCard } from "./CreatorClassesCard";

vi.mock("@/api/virtualClasses");

function virtualClass(overrides: Partial<VirtualClass>): VirtualClass {
  return {
    id: "c1",
    name: "Algebra",
    description: null,
    subjectLabel: null,
    status: "ACTIVE",
    startDate: "2026-01-05",
    endDate: null,
    overLimit: false,
    slots: [],
    createdAt: "2026-01-01T00:00:00Z",
    meetingMode: "PLATFORM",
    meetingUrl: null,
    meetingProvider: null,
    meetingUnavailable: false,
    ...overrides,
  };
}

function listOf(...classes: VirtualClass[]) {
  return {
    classes,
    maxClasses: null,
    activeCount: classes.filter((c) => c.status === "ACTIVE").length,
    timezone: "Africa/Lagos",
    platformVideo: true,
  };
}

function renderCard() {
  render(
    <MemoryRouter>
      <CreatorClassesCard />
    </MemoryRouter>,
  );
}

describe("CreatorClassesCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists active classes with their schedule and a link, leaving out archived ones", async () => {
    vi.mocked(virtualClassesApi.listVirtualClasses).mockResolvedValue(
      listOf(
        virtualClass({
          subjectLabel: "Maths",
          slots: [{ id: "s1", dayOfWeek: 1, startTime: "16:00", durationMinutes: 60 }],
        }),
        virtualClass({ id: "c2", name: "Biology" }),
        virtualClass({ id: "c3", name: "Old class", status: "ARCHIVED" }),
      ),
    );
    renderCard();

    const algebra = await screen.findByRole("link", { name: /Algebra/ });
    expect(algebra).toHaveAttribute("href", "/tutor/classes/c1");
    expect(algebra).toHaveTextContent("Maths");
    expect(algebra).toHaveTextContent(/Mon.*16:00/);
    expect(screen.getByRole("link", { name: /Biology/ })).toHaveTextContent("Not scheduled yet");
    expect(screen.queryByText("Old class")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute(
      "href",
      "/tutor/classes",
    );
  });

  it("shows at most five classes", async () => {
    vi.mocked(virtualClassesApi.listVirtualClasses).mockResolvedValue(
      listOf(...[1, 2, 3, 4, 5, 6].map((n) => virtualClass({ id: `c${n}`, name: `Class ${n}` }))),
    );
    renderCard();

    expect(await screen.findByText("Class 5")).toBeInTheDocument();
    expect(screen.queryByText("Class 6")).not.toBeInTheDocument();
  });

  it("flags classes over the plan limit or needing a meeting link", async () => {
    vi.mocked(virtualClassesApi.listVirtualClasses).mockResolvedValue(
      listOf(
        virtualClass({ overLimit: true, meetingUnavailable: true }),
        virtualClass({ id: "c2", name: "Biology", meetingUnavailable: true }),
      ),
    );
    renderCard();

    const algebra = await screen.findByRole("link", { name: /Algebra/ });
    expect(algebra).toHaveTextContent("Over plan limit");
    expect(algebra).not.toHaveTextContent("Needs a meeting link");
    expect(screen.getByRole("link", { name: /Biology/ })).toHaveTextContent("Needs a meeting link");
  });

  it("invites a tutor with no active classes to create one", async () => {
    vi.mocked(virtualClassesApi.listVirtualClasses).mockResolvedValue(
      listOf(virtualClass({ status: "ARCHIVED" })),
    );
    renderCard();

    expect(await screen.findByRole("link", { name: "Go to Classes" })).toHaveAttribute(
      "href",
      "/tutor/classes",
    );
  });

  it("shows an error and reloads on retry", async () => {
    vi.mocked(virtualClassesApi.listVirtualClasses)
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(listOf(virtualClass({})));
    renderCard();

    await userEvent.click(await screen.findByRole("button", { name: /try again|retry/i }));

    expect(await screen.findByText("Algebra")).toBeInTheDocument();
  });
});
