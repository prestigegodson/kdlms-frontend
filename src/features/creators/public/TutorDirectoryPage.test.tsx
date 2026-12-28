import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as publicTutorsApi from "@/api/publicTutors";
import type { TutorCardData } from "@/api/publicTutors";
import * as teachingApi from "@/api/teaching";
import type { Page } from "@/api/types";
import { TutorDirectoryPage } from "@/features/creators/public/TutorDirectoryPage";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";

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

/** Opens a dropdown, types in it if asked, and picks a choice. */
async function choose(label: string, option: string, typed = "") {
  const field = screen.getByRole("combobox", { name: label });
  await userEvent.click(field);
  if (typed) await userEvent.type(field, typed);
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

const search = () => vi.mocked(publicTutorsApi.searchTutors);

describe("TutorDirectoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuthStore();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    search().mockResolvedValue(pageOf([ADA]));
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [
        { id: "s3", name: "Further Mathematics" },
        { id: "s1", name: "Maths" },
        { id: "s2", name: "Mathematics" },
      ],
      exams: [{ id: "e1", name: "JAMB", subjectIds: [], compulsorySubjectIds: [] }],
      countries: ["NG"],
    });
  });

  it("shows a card linking to the tutor's page", async () => {
    renderPage();

    expect(
      await screen.findByRole("link", { name: "View profile for Ada's Maths" }),
    ).toHaveAttribute("href", "/tutors/ada-maths");
    expect(screen.getByText("Small groups.")).toBeInTheDocument();
    expect(document.querySelector("section li img")).toHaveAttribute(
      "src",
      expect.stringContaining("/api/v1/public/tutors/ada-maths/logo?v=l1"),
    );
    expect(screen.getByText("Biology")).toBeInTheDocument();
    expect(screen.getByText("+1 more")).toBeInTheDocument();
    expect(screen.getByText("JAMB")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 tutor" })).toBeInTheDocument();
    expect(screen.getByText("In person: Ikeja, Nigeria")).toBeInTheDocument();
  });

  it("offers sign in only when nobody is signed in", async () => {
    renderPage();
    await screen.findByRole("link", { name: "View profile for Ada's Maths" });
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");

    act(() =>
      useAuthStore.setState({
        user: {
          id: "u1",
          email: "ada@example.com",
          firstName: "Ada",
          lastName: "Obi",
          role: "TEACHER",
        },
      }),
    );
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("searches with the filters in a shared link, in the visitor's own timezone", async () => {
    renderPage(
      "/tutors?q=ada&subjectId=s1&level=PRIMARY&examId=e1&day=2&time=18:15&inPerson=true&country=NG&place=Ike&page=3",
    );

    await waitFor(() => expect(screen.getByLabelText("Subject")).toHaveValue("Maths"));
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
    expect(screen.getByLabelText("Time")).toHaveValue("6:15 pm");
    expect(screen.getByLabelText("Country")).toHaveValue("Nigeria");
    expect(screen.getByRole("heading", { name: "1 Maths tutor in Ike" })).toBeInTheDocument();
    expect(screen.getByText(/your timezone, Europe\/London/)).toBeInTheDocument();
  });

  it("puts a changed filter in the URL, returns to page 1, and undoes it on Back", async () => {
    const router = renderPage("/tutors?page=2");

    await choose("Subject", "Maths");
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

    await choose("Day", "Tuesday");
    await choose("Time", "6:00 pm", "18:00");
    expect(new URLSearchParams(router.state.location.search).get("time")).toBe("18:00");

    await choose("Day", "Any day");
    expect(router.state.location.search).toBe("");
  });

  it("offers country and place only in person, clearing them when it's turned off", async () => {
    const router = renderPage();
    expect(screen.queryByLabelText("Country")).not.toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("Teaches in person"));
    await choose("Country", "Nigeria");
    expect(router.state.location.search).toBe("?inPerson=true&country=NG");

    await userEvent.click(screen.getByLabelText("Teaches in person"));
    expect(router.state.location.search).toBe("");
  });

  it("keeps a filter chosen while a typed name is still settling", async () => {
    const router = renderPage();
    await userEvent.type(screen.getByLabelText("Tutor name"), "ada");
    await choose("Level", "Primary");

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
    await choose("Level", "Primary");
    await screen.findByRole("link", { name: "View profile for Newer" });

    await act(async () => answerFirst(pageOf([ADA])));
    expect(
      screen.queryByRole("link", { name: "View profile for Ada's Maths" }),
    ).not.toBeInTheDocument();
  });

  it("offers to clear filters when nothing matches", async () => {
    search().mockResolvedValue(pageOf([]));
    const router = renderPage("/tutors?q=nobody");
    await screen.findByText("No tutors match these filters");

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(router.state.location.search).toBe("");
    expect(screen.getByLabelText("Tutor name")).toHaveValue("");
    expect(await screen.findByText("No tutors listed yet")).toBeInTheDocument();
  });

  it("leads back from a page past the end", async () => {
    search().mockResolvedValueOnce(pageOf([], 5));
    const router = renderPage("/tutors?page=9");
    await userEvent.click(await screen.findByRole("button", { name: "Go to the first page" }));
    expect(router.state.location.search).toBe("");
    expect(
      await screen.findByRole("link", { name: "View profile for Ada's Maths" }),
    ).toBeInTheDocument();
  });

  it("retries a failed search", async () => {
    search().mockRejectedValueOnce(new Error("offline"));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("link", { name: "View profile for Ada's Maths" }),
    ).toBeInTheDocument();
  });

  it("still lists tutors when the filter choices fail to load, and can retry them", async () => {
    vi.mocked(teachingApi.getTutorFilters).mockRejectedValueOnce(new Error("offline"));
    renderPage();
    expect(
      await screen.findByRole("link", { name: "View profile for Ada's Maths" }),
    ).toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await choose("Subject", "Maths");
    expect(screen.getByLabelText("Subject")).toHaveValue("Maths");
  });

  it("searches a dropdown, best matches first, by keyboard and everyday name", async () => {
    const router = renderPage();
    const subject = screen.getByLabelText("Subject");
    await userEvent.click(subject);
    await screen.findByRole("option", { name: "Maths" });

    await userEvent.type(subject, "maths");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Maths",
      "Further Mathematics",
      "Mathematics",
    ]);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(router.state.location.search).toBe("?subjectId=s2");
    expect(subject).toHaveValue("Mathematics");

    await userEvent.type(subject, "zzz");
    expect(screen.getByText(/Nothing matches “zzz”/)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(subject).toHaveValue("Mathematics");

    await userEvent.click(screen.getByRole("button", { name: "Clear subject" }));
    expect(router.state.location.search).toBe("");
  });

  it("clears the place when the country changes", async () => {
    const router = renderPage("/tutors?inPerson=true&place=Ike");
    await choose("Country", "Nigeria");
    expect(router.state.location.search).toBe("?inPerson=true&country=NG");
    expect(screen.getByLabelText("City or state/region")).toHaveValue("");
  });

  it("removes one filter at a time when nothing matches", async () => {
    search().mockResolvedValue(pageOf([]));
    const router = renderPage("/tutors?level=PRIMARY&day=2&time=18:00&q=ada");

    await userEvent.click(await screen.findByRole("button", { name: "Remove Tuesday" }));
    expect(router.state.location.search).toBe("?level=PRIMARY&q=ada");
    await userEvent.click(await screen.findByRole("button", { name: "Remove “ada”" }));
    expect(router.state.location.search).toBe("?level=PRIMARY");
  });

  it("says when a shared link's choice is no longer listed", async () => {
    renderPage("/tutors?subjectId=gone");
    await waitFor(() => expect(screen.getByLabelText("Subject")).toHaveValue("No longer listed"));
  });

  describe("card", () => {
    const hours = (dayOfWeek: 1 | 2, startMinute = 960) => ({
      dayOfWeek,
      startMinute,
      endMinute: 1200,
    });

    it("puts the searched subject first, so it isn't hidden", async () => {
      renderPage("/tutors?subjectId=s1");
      const subjects = await screen.findByRole("list", { name: "Subjects" });
      await waitFor(() =>
        expect(within(subjects).getAllByRole("listitem")[0]).toHaveTextContent("Maths"),
      );
    });

    it("shows hours in the tutor's timezone, naming it when it differs", async () => {
      const teaching = { ...ADA.teaching, availability: [hours(1), hours(2)] };
      search().mockResolvedValue(pageOf([{ ...ADA, teaching }]));
      renderPage("/tutors?day=2");

      const week = await screen.findByRole("img", { name: "Usually available Monday, Tuesday" });
      expect(week.querySelector(".bg-brand-500")).toBeNull();
      expect(
        screen.getByText("Usually 4:00 pm to 8:00 pm (Africa/Lagos time)"),
      ).toBeInTheDocument();
    });

    it("points out the chosen day in a shared timezone", async () => {
      const teaching = { ...ADA.teaching, availability: [hours(1), hours(2, 600)] };
      search().mockResolvedValue(pageOf([{ ...ADA, timezone: "Europe/London", teaching }]));
      renderPage("/tutors?day=2");

      const week = await screen.findByRole("img", { name: "Usually available Monday, Tuesday" });
      expect(week.querySelectorAll(".bg-brand-500")).toHaveLength(1);
      expect(screen.getByText("Tuesday: usually 10:00 am to 8:00 pm")).toBeInTheDocument();
    });
  });

  describe("on a phone", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", () => ({
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("opens straight into searching subjects, then returns to the filters", async () => {
      const router = renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Subject: Any subject" }));
      await userEvent.type(screen.getByRole("combobox", { name: "Search subjects" }), "further");
      await userEvent.click(await screen.findByRole("option", { name: "Further Mathematics" }));

      expect(router.state.location.search).toBe("?subjectId=s3");
      await userEvent.click(await screen.findByRole("button", { name: "Show 1 tutor" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Remove Further Mathematics" }));
      expect(router.state.location.search).toBe("");
    });

    it("applies a typed name and place when closed straight after typing", async () => {
      const router = renderPage("/tutors?inPerson=true&page=2");
      await userEvent.click(screen.getByRole("button", { name: "Filters (1)" }));
      await userEvent.type(screen.getByLabelText("Tutor name"), "ada");
      await userEvent.type(screen.getByLabelText("City or state/region"), "Ike");
      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(router.state.location.search).toBe("?inPerson=true&q=ada&place=Ike");
    });

    it("clears everything, including typed text", async () => {
      const router = renderPage("/tutors?level=PRIMARY");
      await userEvent.click(screen.getByRole("button", { name: "Filters (1)" }));
      await userEvent.type(screen.getByLabelText("Tutor name"), "ada");
      await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
      await userEvent.click(screen.getByRole("button", { name: /^Show/ }));
      expect(router.state.location.search).toBe("");
    });
  });
});
