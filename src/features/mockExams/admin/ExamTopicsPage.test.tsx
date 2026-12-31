import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as mockExamsApi from "@/api/mockExams";
import type { Topic } from "@/api/mockExams";
import { ExamTopicsPage } from "./ExamTopicsPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

vi.mock("@/api/mockExams");

const MECHANICS: Topic = { id: "t1", name: "Mechanics", status: "ACTIVE" };
const WAVES: Topic = { id: "t2", name: "Waves", status: "RETIRED" };

const JAMB = {
  id: "e1",
  name: "JAMB",
  subjects: [
    { id: "s1", name: "Physics" },
    { id: "s2", name: "Chemistry" },
  ],
  subjectsSet: true,
};

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/admin/teaching-catalog/e1/topics"]}>
      <Routes>
        <Route path="/admin/teaching-catalog/:examId/topics" element={<ExamTopicsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function choose(name: string, action: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
}

describe("ExamTopicsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(mockExamsApi.listExams).mockResolvedValue([JAMB]);
    vi.mocked(mockExamsApi.listTopics).mockResolvedValue({
      examId: "e1",
      examName: "JAMB",
      subjectId: "s1",
      subjectName: "Physics",
      topics: [MECHANICS, WAVES],
    });
  });

  it("lists the subject's topics by status", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "JAMB topics" })).toBeInTheDocument();
    expect(mockExamsApi.listTopics).toHaveBeenCalledWith("e1", "s1");
    expect(await screen.findByText("Mechanics")).toBeInTheDocument();
    expect(screen.queryByText("Waves")).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Status"), "Retired");
    expect(screen.getByText("Waves")).toBeInTheDocument();
    expect(screen.queryByText("Mechanics")).not.toBeInTheDocument();
  });

  it("switches to another of the exam's subjects", async () => {
    renderPage();
    await userEvent.selectOptions(await screen.findByLabelText("Subject"), "Chemistry");
    expect(mockExamsApi.listTopics).toHaveBeenLastCalledWith("e1", "s2");
    await userEvent.click(await screen.findByRole("button", { name: "Add topic" }));
    await userEvent.type(screen.getByLabelText("Name"), "Bonding");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mockExamsApi.addTopic).toHaveBeenCalledWith("e1", "s2", "Bonding");
  });

  it("asks for the exam's subjects to be set first", async () => {
    vi.mocked(mockExamsApi.listExams).mockResolvedValue([{ ...JAMB, subjectsSet: false }]);
    renderPage();
    expect(await screen.findByText("No subjects set")).toBeInTheDocument();
    expect(mockExamsApi.listTopics).not.toHaveBeenCalled();
  });

  it("adds a topic, showing why a name is refused", async () => {
    vi.mocked(mockExamsApi.addTopic).mockRejectedValueOnce({}).mockResolvedValue(MECHANICS);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Add topic" }));
    await userEvent.type(screen.getByLabelText("Name"), "Optics");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Couldn't save the name.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockExamsApi.addTopic).toHaveBeenLastCalledWith("e1", "s1", "Optics");
    expect(mockExamsApi.listTopics).toHaveBeenCalledTimes(2);
  });

  it("renames a topic", async () => {
    renderPage();
    await choose("Mechanics", "Rename");
    await userEvent.type(screen.getByLabelText("Name"), " 1");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mockExamsApi.renameTopic).toHaveBeenCalledWith("t1", "Mechanics 1");
  });

  it("retires only after confirming", async () => {
    renderPage();
    await choose("Mechanics", "Retire");
    expect(mockExamsApi.retireTopic).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Retire" }));
    expect(mockExamsApi.retireTopic).toHaveBeenCalledWith("t1");
  });

  it("reactivates a retired topic, showing a failure", async () => {
    vi.mocked(mockExamsApi.reactivateTopic).mockRejectedValueOnce({});
    renderPage();
    await userEvent.selectOptions(await screen.findByLabelText("Status"), "Retired");
    await choose("Waves", "Reactivate");
    expect(mockExamsApi.reactivateTopic).toHaveBeenCalledWith("t2");
    expect(await screen.findByText("That action failed")).toBeInTheDocument();
  });

  it("shows when the topics can't be loaded", async () => {
    vi.mocked(mockExamsApi.listTopics).mockRejectedValue({});
    renderPage();
    expect(await screen.findByText("Failed to load the topics")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add topic" })).not.toBeInTheDocument();
  });
});
