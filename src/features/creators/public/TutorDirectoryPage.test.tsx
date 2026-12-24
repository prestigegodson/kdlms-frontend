import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as publicTutorsApi from "@/api/publicTutors";
import type { TutorCardData } from "@/api/publicTutors";
import * as teachingApi from "@/api/teaching";
import type { Page } from "@/api/types";
import { TutorDirectoryPage } from "@/features/creators/public/TutorDirectoryPage";

vi.mock("@/api/publicTutors", async () => {
  const actual = await vi.importActual<typeof import("@/api/publicTutors")>("@/api/publicTutors");
  return { ...actual, searchTutors: vi.fn() };
});
vi.mock("@/api/teaching", async () => {
  const actual = await vi.importActual<typeof import("@/api/teaching")>("@/api/teaching");
  return { ...actual, getTutorFilters: vi.fn() };
});
vi.mock("@/features/creators/creatorProfileDefaults", () => ({
  defaultTimezone: () => "Europe/London",
}));

const ADA: TutorCardData = {
  handle: "ada-maths",
  businessName: "Ada's Maths",
  tutorName: "Ada Lovelace",
  bio: "Small groups.",
  logoVersion: "l1",
  photoVersion: null,
  timezone: "Africa/Lagos",
  teaching: {
    subjects: ["Art", "Biology", "Chemistry", "Maths"].map((name) => ({
      name,
      levels: ["PRIMARY"],
    })),
    exams: [{ name: "JAMB", subjects: ["Physics"] }],
    availability: [],
    inPerson: true,
    country: "NG",
    region: null,
    city: "Ikeja",
  },
};

function pageOf(content: TutorCardData[], totalElements = content.length): Page<TutorCardData> {
  return {
    content,
    totalElements,
    totalPages: Math.ceil(totalElements / 12),
    number: 0,
    size: 12,
  };
}

function renderPage(path = "/tutors") {
  const router = createMemoryRouter([{ path: "/tutors", element: <TutorDirectoryPage /> }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return router;
}

const search = () => vi.mocked(publicTutorsApi.searchTutors);

describe("TutorDirectoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    search().mockResolvedValue(pageOf([ADA]));
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [{ id: "s1", name: "Maths" }],
      exams: [{ id: "e1", name: "JAMB" }],
      countries: ["NG"],
    });
  });

  it("shows a card linking to the tutor's page", async () => {
    renderPage();

    expect(await screen.findByRole("link", { name: "Ada's Maths" })).toHaveAttribute(
      "href",
      "/tutors/ada-maths",
    );
    expect(screen.getByText("Small groups.")).toBeInTheDocument();
    expect(document.querySelector("li img")).toHaveAttribute(
      "src",
      expect.stringContaining("/api/v1/public/tutors/ada-maths/logo?v=l1"),
    );
    expect(screen.getByText("Biology")).toBeInTheDocument();
    expect(screen.getByText("+1 more")).toBeInTheDocument();
    expect(screen.getByText("Physics")).toBeInTheDocument();
    expect(screen.getByText("In person: Ikeja, Nigeria")).toBeInTheDocument();
  });

  it("searches with the filters in a shared link, in the visitor's own timezone", async () => {
    renderPage(
      "/tutors?q=ada&subjectId=s1&level=PRIMARY&examId=e1&day=2&time=18:15&inPerson=true&country=NG&place=Ike&page=3",
    );

    await screen.findByRole("option", { name: "Maths" });
    expect(search()).toHaveBeenCalledWith(
      {
        q: "ada",
        subjectId: "s1",
        level: "PRIMARY",
        examId: "e1",
        day: 2,
        time: "18:15",
        timezone: "Europe/London",
        inPerson: true,
        country: "NG",
        place: "Ike",
      },
      2,
    );
    expect(screen.getByLabelText("Subject")).toHaveValue("s1");
    expect(screen.getByLabelText("Time")).toHaveValue("18:15");
    expect(screen.getByLabelText("Country")).toHaveValue("NG");
    expect(screen.getByText(/your timezone, Europe\/London/)).toBeInTheDocument();
  });

  it("puts a changed filter in the URL, returns to page 1, and undoes it on Back", async () => {
    const router = renderPage("/tutors?page=2");
    await screen.findByRole("option", { name: "Maths" });

    await userEvent.selectOptions(screen.getByLabelText("Subject"), "s1");
    expect(router.state.location.search).toBe("?subjectId=s1");
    await waitFor(() =>
      expect(search()).toHaveBeenLastCalledWith(expect.objectContaining({ subjectId: "s1" }), 0),
    );

    await router.navigate(-1);
    await waitFor(() => expect(screen.getByLabelText("Subject")).toHaveValue(""));
    expect(router.state.location.search).toBe("?page=2");
  });

  it("needs a day before a time, and clears the time with the day", async () => {
    const router = renderPage();
    expect(screen.getByLabelText("Time")).toBeDisabled();

    await userEvent.selectOptions(screen.getByLabelText("Day"), "Tuesday");
    await userEvent.selectOptions(screen.getByLabelText("Time"), "18:00");
    expect(new URLSearchParams(router.state.location.search).get("time")).toBe("18:00");

    await userEvent.selectOptions(screen.getByLabelText("Day"), "Any day");
    expect(router.state.location.search).toBe("");
  });

  it("offers country and place only in person, clearing them when it's turned off", async () => {
    const router = renderPage();
    await screen.findByRole("option", { name: "Maths" });
    expect(screen.queryByLabelText("Country")).not.toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("Teaches in person"));
    await userEvent.selectOptions(screen.getByLabelText("Country"), "Nigeria");
    expect(router.state.location.search).toBe("?inPerson=true&country=NG");

    await userEvent.click(screen.getByLabelText("Teaches in person"));
    expect(router.state.location.search).toBe("");
  });

  it("keeps a filter chosen while a typed name is still settling", async () => {
    const router = renderPage();
    await userEvent.type(screen.getByLabelText("Search by name"), "ada");
    await userEvent.selectOptions(screen.getByLabelText("Level"), "PRIMARY");

    await waitFor(() => {
      const params = new URLSearchParams(router.state.location.search);
      expect(params.get("q")).toBe("ada");
      expect(params.get("level")).toBe("PRIMARY");
    });
  });

  it("ignores a slow answer to an earlier search", async () => {
    let answerFirst: (page: Page<TutorCardData>) => void = () => undefined;
    search().mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
    search().mockResolvedValue(pageOf([{ ...ADA, businessName: "Newer" }]));
    renderPage();
    await userEvent.selectOptions(screen.getByLabelText("Level"), "PRIMARY");
    await screen.findByRole("link", { name: "Newer" });

    await act(async () => answerFirst(pageOf([ADA])));
    expect(screen.queryByRole("link", { name: "Ada's Maths" })).not.toBeInTheDocument();
  });

  it("offers to clear filters when nothing matches", async () => {
    search().mockResolvedValue(pageOf([]));
    const router = renderPage("/tutors?q=nobody");
    await screen.findByText("No tutors match");

    await userEvent.click(screen.getAllByRole("button", { name: "Clear filters" })[0]);
    expect(router.state.location.search).toBe("");
    expect(screen.getByLabelText("Search by name")).toHaveValue("");
    expect(await screen.findByText("No tutors listed yet")).toBeInTheDocument();
  });

  it("leads back from a page past the end", async () => {
    search().mockResolvedValueOnce(pageOf([], 5));
    const router = renderPage("/tutors?page=9");
    await userEvent.click(await screen.findByRole("button", { name: "Go to the first page" }));
    expect(router.state.location.search).toBe("");
    expect(await screen.findByRole("link", { name: "Ada's Maths" })).toBeInTheDocument();
  });

  it("retries a failed search", async () => {
    search().mockRejectedValueOnce(new Error("offline"));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Ada's Maths" })).toBeInTheDocument();
  });

  it("still lists tutors when the filter choices fail to load, and can retry them", async () => {
    vi.mocked(teachingApi.getTutorFilters).mockRejectedValueOnce(new Error("offline"));
    renderPage();
    expect(await screen.findByRole("link", { name: "Ada's Maths" })).toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("option", { name: "Maths" })).toBeInTheDocument();
  });
});
