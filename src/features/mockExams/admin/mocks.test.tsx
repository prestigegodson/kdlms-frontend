import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/api/mockExams";
import { SamplePaperModal } from "./components/SamplePaperModal";
import { MockEditorPage } from "./MockEditorPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

vi.mock("@/api/mockExams", async (importActual) => {
  const actual = await importActual<typeof api>();
  return {
    ...actual,
    listExams: vi.fn(),
    getMock: vi.fn(),
    createMock: vi.fn(),
    editMock: vi.fn(),
    drawSample: vi.fn(),
    getTopicAvailability: vi.fn(),
  };
});

const MOCK: api.MockExam = {
  id: "m1",
  examId: "e1",
  subjectId: "s1",
  title: "Mock 1",
  instructions: "Answer all.",
  durationMinutes: 45,
  questionCount: 20,
  topics: [{ topicId: "t2", questionCount: 5 }],
  free: true,
  status: "DRAFT",
};

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: "/admin/mock-exams/mocks/new", element: <MockEditorPage /> },
      { path: "/admin/mock-exams/mocks/:mockId", element: <MockEditorPage /> },
      { path: "*", element: null },
    ],
    { initialEntries: [`/admin/mock-exams/mocks/${path}`] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

async function fill(label: string | RegExp, value: string) {
  const input = await screen.findByLabelText(label);
  await userEvent.clear(input);
  await userEvent.type(input, value);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.listExams).mockResolvedValue([
    { id: "e1", name: "JAMB", subjects: [{ id: "s1", name: "Physics" }], subjectsSet: true },
  ]);
  vi.mocked(api.getTopicAvailability).mockResolvedValue({
    total: 50,
    topics: [
      { topicId: "t1", name: "Mechanics", status: "ACTIVE", available: 12 },
      { topicId: "t2", name: "Waves", status: "RETIRED", available: 6 },
    ],
  });
  vi.mocked(api.getMock).mockResolvedValue(MOCK);
});

describe("MockEditorPage", () => {
  it("creates a mock, flagging shortages and topics over the total", async () => {
    vi.mocked(api.createMock).mockResolvedValue(MOCK);
    const router = renderAt("new?exam=e1&subject=s1");
    await fill("Title", "Mock 1");
    expect(screen.queryByLabelText(/Waves/)).not.toBeInTheDocument();
    expect(screen.getByText("12 available")).toBeInTheDocument();

    await fill("Total questions", "51");
    expect(screen.getByText("Only 50 available")).toBeInTheDocument();
    await fill(/Mechanics/, "13");
    expect(screen.getByText("Only 12 available")).toBeInTheDocument();
    await fill("Total questions", "8");
    expect(
      screen.getByText("The topics add up to 13, more than the total of 8."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await fill("Total questions", "40");
    await fill(/Mechanics/, "10");
    expect(screen.getByText("10 from topics, 30 at random.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: "Free" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(api.createMock).toHaveBeenCalledWith("e1", "s1", {
      title: "Mock 1",
      instructions: "",
      durationMinutes: 60,
      questionCount: 40,
      topics: [{ topicId: "t1", questionCount: 10 }],
      free: true,
    });
    await waitFor(() => expect(router.state.location.search).toBe("?exam=e1&subject=s1&tab=mocks"));
  });

  it("edits a mock, keeping its retired topic, and shows a refusal", async () => {
    vi.mocked(api.editMock).mockRejectedValue({});
    renderAt("m1");
    expect(await screen.findByLabelText(/Waves \(retired\)/)).toHaveValue(5);
    await userEvent.click(screen.getByRole("switch", { name: "Free" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(api.editMock).toHaveBeenCalledWith("m1", {
      title: "Mock 1",
      instructions: "Answer all.",
      durationMinutes: 45,
      questionCount: 20,
      topics: [{ topicId: "t2", questionCount: 5 }],
      free: false,
    });
    expect(await screen.findByText("Couldn't save the mock exam.")).toBeInTheDocument();
  });

  it("needs an exam and a subject it covers", async () => {
    renderAt("new?exam=e1&subject=other");
    expect(await screen.findByText(/Choose an exam and a subject/)).toBeInTheDocument();
  });
});

describe("SamplePaperModal", () => {
  const question = (id: string, prompt: string): api.MockQuestion => ({
    id,
    examId: "e1",
    subjectId: "s1",
    passageId: "p1",
    type: "FILL_IN_THE_GAP",
    prompt,
    points: 1,
    options: [],
    acceptedAnswers: ["9.8"],
    status: "ACTIVE",
  });

  it("plays a drawn paper with its passage, then draws another", async () => {
    vi.mocked(api.drawSample)
      .mockResolvedValueOnce({
        questions: [question("q1", "<p>First?</p>")],
        passages: [{ id: "p1", examId: "e1", subjectId: "s1", title: "Bees", body: "<p>Buzz</p>" }],
      })
      .mockResolvedValue({ questions: [question("q2", "<p>Second?</p>")], passages: [] });
    render(<SamplePaperModal mockId="m1" onClose={vi.fn()} />);
    expect(await screen.findByText("45 minutes")).toBeInTheDocument();
    expect(screen.getByText(/what learners see/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start preview" }));
    expect(screen.getByText("First?")).toBeInTheDocument();
    expect(screen.getByText("Buzz")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Draw another" }));
    await userEvent.click(await screen.findByRole("button", { name: "Start preview" }));
    expect(screen.getByText("Second?")).toBeInTheDocument();
    expect(api.drawSample).toHaveBeenCalledTimes(2);
  });

  it("says why a paper can't be drawn", async () => {
    vi.mocked(api.drawSample).mockRejectedValue({});
    render(<SamplePaperModal mockId="m1" onClose={vi.fn()} />);
    expect(await screen.findByText("Failed to draw a paper")).toBeInTheDocument();
  });
});
