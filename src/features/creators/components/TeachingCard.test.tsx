import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreatorProfile } from "@/api/creators";
import * as teachingApi from "@/api/teaching";
import type { TeachingDetails } from "@/api/teaching";
import { TeachingCard } from "./TeachingCard";

vi.mock("@/api/teaching", async () => ({
  ...(await vi.importActual<typeof import("@/api/teaching")>("@/api/teaching")),
  getMyTeaching: vi.fn(),
  updateMyTeaching: vi.fn(),
  getTutorFilters: vi.fn(),
}));

const PROFILE = {
  timezone: "Africa/Lagos",
  publicHandle: "ada",
  publicProfileEnabled: true,
} as CreatorProfile;

const EMPTY: TeachingDetails = {
  directoryListed: false,
  inPerson: false,
  country: null,
  region: null,
  city: null,
  subjects: [],
  exams: [],
  availability: [],
};

const PHYSICS = { id: "s1", name: "Physics", status: "ACTIVE" as const };
const JAMB = { id: "e1", name: "JAMB", status: "ACTIVE" as const };

const FULL: TeachingDetails = {
  directoryListed: true,
  inPerson: true,
  country: "NG",
  region: "Lagos",
  city: "Ikeja",
  subjects: [{ subject: PHYSICS, levels: ["SENIOR_SECONDARY"] }],
  exams: [{ exam: JAMB, subjects: [PHYSICS] }],
  availability: [{ dayOfWeek: 1, startMinute: 1200, endMinute: 1440 }],
};

const LIST_SWITCH = { name: "List me on the tutors page" };

async function save() {
  await userEvent.click(screen.getByRole("button", { name: "Save teaching details" }));
}

describe("TeachingCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(teachingApi.getMyTeaching).mockResolvedValue(EMPTY);
    vi.mocked(teachingApi.updateMyTeaching).mockResolvedValue(EMPTY);
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [
        { id: "s1", name: "Physics" },
        { id: "s2", name: "French" },
      ],
      exams: [{ id: "e1", name: "JAMB", subjectIds: [], compulsorySubjectIds: [] }],
      countries: [],
    });
  });

  it("saves back every loaded field, including hours that end at midnight", async () => {
    vi.mocked(teachingApi.getMyTeaching).mockResolvedValue(FULL);
    vi.mocked(teachingApi.updateMyTeaching).mockResolvedValue(FULL);
    render(<TeachingCard profile={PROFILE} />);

    expect(await screen.findByLabelText("Monday to, row 1")).toHaveValue("00:00");
    await save();

    expect(teachingApi.updateMyTeaching).toHaveBeenCalledWith({
      ...FULL,
      subjects: [{ subject: { id: "s1" }, levels: ["SENIOR_SECONDARY"] }],
      exams: [{ exam: { id: "e1" }, subjects: [{ id: "s1" }] }],
    });
    expect(await screen.findByText("Teaching details updated.")).toBeInTheDocument();
  });

  it("adds a listed subject with a level and a suggested one", async () => {
    render(<TeachingCard profile={PROFILE} />);

    await userEvent.type(await screen.findByRole("combobox", { name: "Add a subject" }), "fre");
    await userEvent.click(screen.getByRole("option", { name: "French" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Adult/ }));
    await userEvent.click(screen.getByRole("button", { name: "Suggest a subject" }));
    await userEvent.type(screen.getByLabelText("Suggest a subject"), "  Latin   Prose {Enter}");
    const latin = screen.getByRole("group", { name: "Latin Prose" });
    expect(within(latin).getByText("Pending")).toBeInTheDocument();

    await save();
    expect(screen.getByText("Choose at least one level for Latin Prose.")).toBeInTheDocument();
    expect(teachingApi.updateMyTeaching).not.toHaveBeenCalled();

    await userEvent.click(within(latin).getByRole("checkbox", { name: /University/ }));
    await save();
    expect(teachingApi.updateMyTeaching).toHaveBeenCalledWith({
      ...EMPTY,
      subjects: [
        { subject: { id: "s2" }, levels: ["ADULT"] },
        { subject: { name: "Latin Prose" }, levels: ["UNIVERSITY"] },
      ],
    });
  });

  it("filters subjects as you type and hides those already added", async () => {
    render(<TeachingCard profile={PROFILE} />);

    const search = await screen.findByRole("combobox", { name: "Add a subject" });
    await userEvent.type(search, "PHY");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Physics"]);
    await userEvent.click(screen.getByRole("option", { name: "Physics" }));

    expect(search).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await userEvent.click(search);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["French"]);
  });

  it("adds a subject by keyboard without saving the form", async () => {
    render(<TeachingCard profile={PROFILE} />);

    const search = await screen.findByRole("combobox", { name: "Add a subject" });
    await userEvent.type(search, "{Enter}");
    await userEvent.type(search, "{ArrowDown}{ArrowDown}{Enter}");

    expect(screen.getByRole("group", { name: "French" })).toBeInTheDocument();
    // A save attempt would ask for French's level.
    expect(screen.queryByText("Choose at least one level for French.")).not.toBeInTheDocument();
    expect(teachingApi.updateMyTeaching).not.toHaveBeenCalled();
  });

  it("carries a search with no match into the suggestion", async () => {
    render(<TeachingCard profile={PROFILE} />);

    await userEvent.type(await screen.findByRole("combobox", { name: "Add a subject" }), "Latin");
    expect(
      screen.getByText("No matching subjects. You can suggest it instead."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Suggest a subject" }));

    expect(screen.getByLabelText("Suggest a subject")).toHaveValue("Latin");
  });

  it("uses the listed item when a suggestion is already on the list", async () => {
    render(<TeachingCard profile={PROFILE} />);

    await userEvent.click(await screen.findByRole("button", { name: "Suggest an exam" }));
    await userEvent.type(screen.getByLabelText("Suggest an exam"), "jamb");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    const jamb = screen.getByRole("group", { name: "JAMB" });
    expect(within(jamb).queryByText("Pending")).not.toBeInTheDocument();
  });

  it("offers only the subjects an exam covers, keeping those already added", async () => {
    vi.mocked(teachingApi.getMyTeaching).mockResolvedValue({
      ...EMPTY,
      exams: [{ exam: JAMB, subjects: [PHYSICS] }],
    });
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [
        { id: "s1", name: "Physics" },
        { id: "s2", name: "French" },
        { id: "s3", name: "Biology" },
      ],
      exams: [{ id: "e1", name: "JAMB", subjectIds: ["s2"], compulsorySubjectIds: ["s2"] }],
      countries: [],
    });
    render(<TeachingCard profile={PROFILE} />);

    const jamb = await screen.findByRole("group", { name: "JAMB" });
    expect(within(jamb).getByText("Physics")).toBeInTheDocument();
    expect(within(jamb).queryByRole("button", { name: "Suggest a subject" })).toBeNull();
    const search = within(jamb).getByRole("combobox");
    await userEvent.click(search);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["French"]);
    await userEvent.type(search, "bio");
    expect(within(jamb).getByRole("status")).toHaveTextContent(/^No matching subjects\.$/);
  });

  it("starts an added exam with its compulsory subjects, which can be removed", async () => {
    vi.mocked(teachingApi.getTutorFilters).mockResolvedValue({
      subjects: [
        { id: "s1", name: "Physics" },
        { id: "s2", name: "French" },
      ],
      exams: [{ id: "e1", name: "JAMB", subjectIds: ["s1", "s2"], compulsorySubjectIds: ["s2"] }],
      countries: [],
    });
    render(<TeachingCard profile={PROFILE} />);

    await userEvent.click(await screen.findByRole("combobox", { name: "Add an exam" }));
    await userEvent.click(screen.getByRole("option", { name: "JAMB" }));
    const jamb = screen.getByRole("group", { name: "JAMB" });
    expect(within(jamb).queryByText("Physics")).not.toBeInTheDocument();
    await userEvent.click(within(jamb).getByRole("combobox"));
    await userEvent.click(screen.getByRole("option", { name: "Physics" }));
    await userEvent.click(within(jamb).getByRole("button", { name: "Remove French from JAMB" }));

    await save();
    expect(teachingApi.updateMyTeaching).toHaveBeenCalledWith({
      ...EMPTY,
      exams: [{ exam: { id: "e1" }, subjects: [{ id: "s1" }] }],
    });
  });

  it("offers every subject for an exam with none set", async () => {
    vi.mocked(teachingApi.getMyTeaching).mockResolvedValue({
      ...EMPTY,
      exams: [{ exam: JAMB, subjects: [] }],
    });
    render(<TeachingCard profile={PROFILE} />);

    const jamb = await screen.findByRole("group", { name: "JAMB" });
    await userEvent.click(within(jamb).getByRole("combobox"));
    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(within(jamb).getByRole("button", { name: "Suggest a subject" })).toBeInTheDocument();
  });

  it("explains why listing can't be turned on, and allows it once it can", async () => {
    const { rerender } = render(
      <TeachingCard profile={{ ...PROFILE, publicProfileEnabled: false }} />,
    );

    expect(await screen.findByRole("switch", LIST_SWITCH)).toBeDisabled();
    expect(
      screen.getByText(
        "To turn this on, first publish your public page and add at least one approved subject or exam.",
      ),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("combobox", { name: "Add an exam" }));
    await userEvent.click(screen.getByRole("option", { name: "JAMB" }));
    expect(screen.getByRole("switch", LIST_SWITCH)).toBeDisabled();
    rerender(<TeachingCard profile={PROFILE} />);
    expect(screen.getByRole("switch", LIST_SWITCH)).toBeEnabled();
  });

  it("can always be unlisted", async () => {
    vi.mocked(teachingApi.getMyTeaching).mockResolvedValue({ ...EMPTY, directoryListed: true });
    render(<TeachingCard profile={PROFILE} />);

    const listing = await screen.findByRole("switch", LIST_SWITCH);
    expect(listing).toBeEnabled();
    await userEvent.click(listing);
    expect(listing).toHaveAttribute("aria-checked", "false");
  });

  it("catches overlapping hours before saving", async () => {
    render(<TeachingCard profile={PROFILE} />);

    const add = await screen.findByRole("button", { name: "Add Monday hours" });
    await userEvent.click(add);
    await userEvent.click(add);
    fireEvent.change(screen.getByLabelText("Monday from, row 2"), { target: { value: "16:00" } });
    await save();

    expect(screen.getByText("Monday: your one-on-one hours overlap.")).toBeInTheDocument();
    expect(teachingApi.updateMyTeaching).not.toHaveBeenCalled();
  });

  it("needs a country and city to teach in person", async () => {
    render(<TeachingCard profile={PROFILE} />);

    await userEvent.click(await screen.findByRole("switch", { name: "I teach in person" }));
    await userEvent.selectOptions(screen.getByLabelText("Country"), "Nigeria");
    await save();

    expect(
      screen.getByText("Add the country and city where you teach in person."),
    ).toBeInTheDocument();
  });

  it("can't be saved when loading failed", async () => {
    vi.mocked(teachingApi.getMyTeaching).mockRejectedValue({});
    render(<TeachingCard profile={PROFILE} />);

    expect(await screen.findByText("Failed to load your teaching details.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save teaching details" })).not.toBeInTheDocument();
  });
});
