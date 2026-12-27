import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as classMessages from "@/api/classMessages";
import * as quizzes from "@/api/classTakeHomeQuizzes";
import { ApiError } from "@/api/client";
import type { CreatorPlanView } from "@/api/creatorPlan";
import * as joinRequests from "@/api/joinRequests";
import * as learners from "@/api/learners";
import * as lessonNotes from "@/api/lessonNotes";
import * as virtualClasses from "@/api/virtualClasses";
import { doTools } from "@/features/agent/doTools";
import type { DoContext } from "@/features/agent/doTools/records";
import type { Proposal } from "@/features/agent/runAgent";

vi.mock("@/api/classMessages");
vi.mock("@/api/classTakeHomeQuizzes");
vi.mock("@/api/joinRequests");
vi.mock("@/api/learners");
vi.mock("@/api/lessonNotes");
vi.mock("@/api/virtualClasses");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [MATHS, PIANO, TOBI, SESSION, REQUEST] = [1, 2, 3, 4, 5].map(id);
/** Fourteen hours ahead of UTC, so nowhere the tests run is on the same clock. */
const ZONE = "Pacific/Kiritimati";

const openPath = vi.fn();
const TUTOR: DoContext = {
  role: "CREATOR",
  scope: null,
  billing: false,
  communication: false,
  plan: {
    communication: true,
    takeHomeQuiz: true,
    lessonNotes: true,
    directVideo: false,
  } as CreatorPlanView,
  openPath,
};

// Null fields are left out, as the API does.
const maths = {
  id: MATHS,
  name: "Maths",
  subjectLabel: "Mathematics",
  status: "ACTIVE",
  startDate: "2026-01-05",
  overLimit: false,
  slots: [],
  meetingMode: "EXTERNAL",
  meetingUrl: "https://zoom.us/j/SECRET",
  meetingProvider: "ZOOM",
} as unknown as virtualClasses.VirtualClass;

const mine = (extra: Partial<virtualClasses.VirtualClassList> = {}) => ({
  classes: [maths, { ...maths, id: PIANO, name: "Piano", status: "ARCHIVED" as const }],
  maxClasses: 5,
  activeCount: 1,
  timezone: ZONE,
  platformVideo: true,
  ...extra,
});

const session = {
  id: SESSION,
  classId: MATHS,
  className: "Maths",
  // 09:00 on the 2nd in ZONE, still the 1st in UTC.
  scheduledStart: "2026-10-01T19:00:00Z",
  scheduledEnd: "2026-10-01T20:00:00Z",
  status: "SCHEDULED",
  editable: true,
} as virtualClasses.Occurrence;

const tobi = {
  id: TOBI,
  firstName: "Tobi",
  lastName: "Ade",
  dateOfBirth: "2015-05-04",
  minor: true,
  status: "INVITE_EXPIRED",
  email: "parent.secret@mail.com",
  loginId: "SECRET-login",
  guardians: [],
  classes: [],
} as unknown as learners.Learner;

const request: joinRequests.JoinRequest = {
  id: REQUEST,
  name: "Bola Ahmed Musa",
  email: "bola.secret@mail.com",
  phone: "SECRET-0803",
  message: "Evenings please",
  status: "PENDING",
  createdAt: "2026-09-30T10:00:00Z",
  updatedAt: "2026-09-30T10:00:00Z",
  handledAt: null,
};

const roster = (guardianAccess = true): learners.LearnerRoster => ({
  learners: [tobi],
  guardianAccess,
  maxStudentsPerClass: 10,
});

function tool(name: string, context = TUTOR) {
  const found = doTools(context).find((candidate) => candidate.name === name);
  if (!found) {
    throw new Error(`No tool ${name}`);
  }
  return found;
}

async function propose(name: string, args: object): Promise<Proposal> {
  const found = tool(name);
  if (!("propose" in found)) {
    throw new Error(`${name} is not a change`);
  }
  return found.propose(args as Record<string, unknown>);
}

async function look(name: string, args: object = {}): Promise<string> {
  const found = tool(name);
  if (!("run" in found)) {
    throw new Error(`${name} is not a look-up`);
  }
  return (await found.run(args as Record<string, unknown>)) as string;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00Z") });
  vi.mocked(virtualClasses.listVirtualClasses).mockResolvedValue(mine());
  vi.mocked(virtualClasses.listOccurrences).mockResolvedValue({
    timezone: ZONE,
    occurrences: [session],
  });
  vi.mocked(learners.listLearners).mockResolvedValue(roster());
  vi.mocked(joinRequests.listJoinRequests).mockResolvedValue({
    content: [request],
    totalElements: 1,
    totalPages: 1,
    number: 0,
    size: 200,
  });
  vi.mocked(joinRequests.getPendingJoinRequestCount).mockResolvedValue({ count: 0 });
});

afterEach(() => vi.useRealTimers());

describe("which tools a tutor gets", () => {
  const names = (plan: DoContext["plan"]) => doTools({ ...TUTOR, plan }).map(({ name }) => name);

  it("follows the plan", () => {
    const paid = ["announce_to_class", "draft_quiz", "draft_lesson_note"];
    expect(names(TUTOR.plan)).toEqual(expect.arrayContaining(paid));
    expect(names(null).filter((name) => paid.includes(name))).toEqual([]);
    expect(names(null)).toContain("add_session");
  });

  it("leaves room for the chat within the backend's limits", () => {
    const tools = doTools(TUTOR);
    expect(tools.length).toBeLessThanOrEqual(36);
    expect(JSON.stringify(tools).length).toBeLessThan(15_000);
  });
});

describe("look-ups", () => {
  it("gives today and session times in the tutor's zone", async () => {
    const result = await look("upcoming_sessions");
    expect(result).toContain("Today there: Friday 2 October (2026-10-02)");
    expect(result).toContain("date: 2026-10-02 | start: 09:00 | minutes: 60");
    expect(virtualClasses.listOccurrences).toHaveBeenCalledWith(
      "2026-10-02",
      "2026-10-15",
      undefined,
    );
  });

  it("never includes private details", async () => {
    const results = [
      await look("list_my_classes"),
      await look("find_learner", { search: "tobi ade" }),
      await look("list_join_requests"),
      await look("upcoming_sessions"),
    ].join("\n");
    expect(results).toContain("guardian_email: pa***@mail.com");
    expect(results).toContain("Evenings please");
    expect(results).not.toMatch(/SECRET/i);
    expect(results).not.toContain("2015-05-04");
  });
});

describe("classes", () => {
  it("keeps everything not mentioned, the meeting link included", async () => {
    vi.mocked(virtualClasses.updateVirtualClass).mockResolvedValue(maths);
    const proposal = await propose("update_class", { class_id: MATHS, name: "Algebra" });
    expect(proposal.rows).toEqual([{ label: "Name", before: "Maths", after: "Algebra" }]);
    expect(virtualClasses.updateVirtualClass).not.toHaveBeenCalled();
    await proposal.save("");
    expect(virtualClasses.updateVirtualClass).toHaveBeenCalledWith(MATHS, {
      name: "Algebra",
      subjectLabel: "Mathematics",
      description: null,
      startDate: "2026-01-05",
      endDate: null,
      meetingMode: "EXTERNAL",
      meetingUrl: "https://zoom.us/j/SECRET",
    });
  });

  it("creates in the plan's video room, starting today in the tutor's zone", async () => {
    vi.mocked(virtualClasses.createVirtualClass).mockResolvedValue(maths);
    await (await propose("create_class", { name: "Maths" })).save("");
    expect(virtualClasses.createVirtualClass).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: "2026-10-02",
        meetingMode: "PLATFORM",
        meetingUrl: null,
      }),
    );
  });

  it.each([
    [{}, { platformVideo: false }, /Google Meet or Zoom/],
    [{ meeting: "PLATFORM" }, { platformVideo: false }, /doesn't include Platform Video/],
    [{ meeting_link: "https://evil.example/x" }, {}, /Google Meet or Zoom/],
    [{ meeting: "ONE_ON_ONE" }, {}, /not available/],
    [{}, { maxClasses: 1 }, /allows 1 active class/],
    [{ end_date: "2026-01-01" }, {}, /before the start/],
    [{}, { timezone: null }, /Profile/],
  ])("refuses to create with %j and %j", async (args, list, message) => {
    vi.mocked(virtualClasses.listVirtualClasses).mockResolvedValue(mine(list));
    await expect(propose("create_class", { name: "New", ...args })).rejects.toThrow(message);
  });
});

describe("sessions", () => {
  const args = { class_id: MATHS, date: "2026-10-05", start_time: "16:30", minutes: 45 };

  it("sends the tutor's own date and time", async () => {
    vi.mocked(virtualClasses.addOneOffSession).mockResolvedValue(session);
    const proposal = await propose("add_session", args);
    expect(proposal.rows).toContainEqual({
      label: "When",
      after: "Monday 5 October 2026, 16:30, 45 minutes",
    });
    expect(proposal.rows).toContainEqual({ label: "Time zone", after: ZONE });
    expect(virtualClasses.addOneOffSession).not.toHaveBeenCalled();
    await proposal.save("");
    expect(virtualClasses.addOneOffSession).toHaveBeenCalledWith(MATHS, {
      date: "2026-10-05",
      startTime: "16:30",
      durationMinutes: 45,
    });
  });

  it.each([
    [{ start_time: "4pm" }, /HH:mm/],
    [{ minutes: 2 }, /from 5 to 480/],
    [{ class_id: PIANO }, /archived/],
    [{ class_id: id(99) }, /no class/],
  ])("refuses %j", async (extra, message) => {
    await expect(propose("add_session", { ...args, ...extra })).rejects.toThrow(message);
  });

  it("moves only the time, showing both and who is emailed", async () => {
    const proposal = await propose("reschedule_session", {
      session_id: SESSION,
      start_time: "11:00",
    });
    expect(proposal.rows[1]).toEqual({
      label: "When",
      before: "Friday 2 October 2026, 09:00, 60 minutes",
      after: "Friday 2 October 2026, 11:00, 60 minutes",
    });
    expect(proposal.notes[0]).toContain("emailed");
    await proposal.save("");
    expect(virtualClasses.rescheduleSession).toHaveBeenCalledWith(SESSION, {
      date: "2026-10-02",
      startTime: "11:00",
      durationMinutes: 60,
    });
  });

  it("refuses a session that can't change", async () => {
    vi.mocked(virtualClasses.listOccurrences).mockResolvedValue({
      timezone: ZONE,
      occurrences: [{ ...session, editable: false }],
    });
    await expect(
      propose("reschedule_session", { session_id: SESSION, start_time: "11:00" }),
    ).rejects.toThrow(/Only an upcoming session/);
  });
});

describe("learners and join requests", () => {
  const child = { first_name: "Tobi", last_name: "Ade", is_child: true };

  it("must be told whether it's a child", async () => {
    await expect(
      propose("add_learner", { first_name: "Tobi", last_name: "Ade", email: "a@b.co" }),
    ).rejects.toThrow(/is_child is required/);
  });

  it("asks for a guardian's email only when the plan uses one", async () => {
    await expect(propose("add_learner", child)).rejects.toThrow(/email is required/);
    vi.mocked(learners.listLearners).mockResolvedValue(roster(false));
    vi.mocked(learners.addLearner).mockResolvedValue({
      learner: tobi,
      credentials: { loginId: "SECRET-login", temporaryPassword: "SECRET-pw" },
    });
    const { credentials, ...told } = await (await propose("add_learner", child)).save("");
    expect(credentials).toEqual({
      learnerName: "Tobi Ade",
      loginId: "SECRET-login",
      temporaryPassword: "SECRET-pw",
    });
    expect(JSON.stringify(told)).not.toMatch(/SECRET/i);
    expect(learners.addLearner).toHaveBeenCalledWith(expect.objectContaining({ email: null }));
  });

  it("enrolls only those not already in the class", async () => {
    await (await propose("enroll_learner", { class_id: MATHS, learner_ids: [TOBI] })).save("");
    expect(learners.enrollLearners).toHaveBeenCalledWith(MATHS, [TOBI]);
    vi.mocked(learners.listLearners).mockResolvedValue({
      ...roster(),
      learners: [{ ...tobi, classes: [{ id: MATHS, name: "Maths" }] }],
    });
    await expect(
      propose("enroll_learner", { class_id: MATHS, learner_ids: [TOBI] }),
    ).rejects.toThrow(/Already enrolled/);
  });

  it("accepts with the request's own email, adding before marking", async () => {
    vi.mocked(learners.addLearner).mockResolvedValue({ learner: tobi, credentials: null });
    const proposal = await propose("accept_join_request", {
      request_id: REQUEST,
      is_child: false,
      email: "attacker@evil.example",
      class_ids: [MATHS],
    });
    expect(proposal.rows).toContainEqual({ label: "Email", after: request.email });
    const told = await proposal.save("");
    expect(learners.addLearner).toHaveBeenCalledWith({
      firstName: "Bola",
      lastName: "Ahmed Musa",
      dateOfBirth: null,
      minor: false,
      email: request.email,
      classIds: [MATHS],
    });
    expect(vi.mocked(learners.addLearner).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(joinRequests.markJoinRequestAdded).mock.invocationCallOrder[0],
    );
    expect(JSON.stringify(told)).not.toMatch(/secret/i);
  });

  it("doesn't mark the request when adding fails, and says so when marking fails", async () => {
    const args = { request_id: REQUEST, is_child: false };
    vi.mocked(learners.addLearner).mockRejectedValueOnce(new ApiError(422, "Already added."));
    await expect((await propose("accept_join_request", args)).save("")).rejects.toThrow(
      "Already added.",
    );
    expect(joinRequests.markJoinRequestAdded).not.toHaveBeenCalled();

    vi.mocked(learners.addLearner).mockResolvedValue({ learner: tobi, credentials: null });
    vi.mocked(joinRequests.markJoinRequestAdded).mockRejectedValue(new Error("offline"));
    const { message } = await (await propose("accept_join_request", args)).save("");
    expect(message).toMatch(/was added\. The request couldn't be marked/);
  });

  it("dismisses a request", async () => {
    await (await propose("decline_join_request", { request_id: REQUEST })).save("");
    expect(joinRequests.dismissJoinRequest).toHaveBeenCalledWith(REQUEST);
  });
});

describe("content", () => {
  const quiz = {
    class_id: MATHS,
    title: "Algebra",
    questions: [
      {
        type: "SINGLE_CHOICE",
        prompt: "Is 1 < 2 & \\(x^2\\)?",
        options: [
          { text: "<b>Yes</b>", correct: true },
          { text: "No", correct: false },
        ],
      },
      { type: "FILL_IN_THE_GAP", prompt: "2 + 2 = ?", answer: "4", points: 2 },
    ],
  };

  it("announces the edited text to those within the plan", async () => {
    vi.mocked(learners.getClassRoster).mockResolvedValue({
      learners: [
        { firstName: "Tobi", lastName: "Ade", overLimit: false },
        { firstName: "Late", lastName: "Comer", overLimit: true },
      ],
    } as learners.ClassRoster);
    vi.mocked(classMessages.announceToClass).mockResolvedValue({ delivered: 1, emailed: 1 });
    const proposal = await propose("announce_to_class", { class_id: MATHS, message: "Hi" });
    expect(proposal.text).toBe("Hi");
    expect(proposal.rows[1]).toEqual({ label: "Learners (1)", after: "Tobi Ade" });
    await proposal.save("Hi, edited");
    expect(classMessages.announceToClass).toHaveBeenCalledWith(MATHS, "Hi, edited");
  });

  it("saves a quiz as escaped HTML, then opens it", async () => {
    vi.mocked(quizzes.createClassQuiz).mockResolvedValue({ id: "q1" } as quizzes.ClassQuizView);
    const proposal = await propose("draft_quiz", quiz);
    expect(quizzes.createClassQuiz).not.toHaveBeenCalled();
    await proposal.save("");
    const [first, second] = vi.mocked(quizzes.saveClassQuizQuestions).mock.calls[0][2];
    expect(first.prompt).toBe(
      '<p>Is 1 &lt; 2 &amp; <span data-type="inline-math" data-latex="x^2"></span>?</p>',
    );
    expect(first.options[0]).toEqual({
      id: null,
      label: "&lt;b&gt;Yes&lt;/b&gt;",
      correct: true,
    });
    expect(second).toMatchObject({ points: 2, answerKeys: [{ id: null, expectedAnswer: "4" }] });
    expect(quizzes.publishClassQuiz).not.toHaveBeenCalled();
    expect(openPath).toHaveBeenCalledWith(`/tutor/quizzes/${MATHS}/q1`);
  });

  it("shows the same card when worked out again later, as Confirm does", async () => {
    const before = await propose("draft_quiz", quiz);
    vi.setSystemTime(new Date("2026-10-01T12:05:00Z"));
    expect((await propose("draft_quiz", quiz)).rows).toEqual(before.rows);
  });

  it.each(["\u0005c(\\frac{3}{4}\\)", "\\(\\frac{3}{4}\\u0005c)", "\\(\frac{3}{4}\\)"])(
    "sends broken maths back to the model rather than showing it: %j",
    async (prompt) => {
      const questions = [{ ...quiz.questions[1], prompt }];
      await expect(propose("draft_quiz", { ...quiz, questions })).rejects.toThrow(
        "broken character",
      );
    },
  );

  it("says when the quiz was created without its questions", async () => {
    vi.mocked(quizzes.createClassQuiz).mockResolvedValue({ id: "q1" } as quizzes.ClassQuizView);
    vi.mocked(quizzes.saveClassQuizQuestions).mockRejectedValue(new ApiError(422, "Too long."));
    const { message } = await (await propose("draft_quiz", quiz)).save("");
    expect(message).toMatch(/was created, but its questions may not have been saved\. Too long\./);
    expect(openPath).toHaveBeenCalledWith(expect.any(String), { keepPanel: true });
  });

  it.each([
    [[], /empty/],
    [Array(11).fill(quiz.questions[1]), /at most 10/],
    [[{ type: "SINGLE_CHOICE", prompt: "?", options: [{ text: "A", correct: true }] }], /two/],
    [
      [
        {
          type: "SINGLE_CHOICE",
          prompt: "?",
          options: [
            { text: "A", correct: true },
            { text: "B", correct: true },
          ],
        },
      ],
      /exactly one/,
    ],
    [[{ type: "FILL_IN_THE_GAP", prompt: "?" }], /answer is required/],
    [[{ type: "HOTSPOT", prompt: "?" }], /must be one of/],
  ])("refuses bad questions %#", async (questions, message) => {
    await expect(propose("draft_quiz", { ...quiz, questions })).rejects.toThrow(message);
  });

  it("saves a structured lesson note draft and opens it", async () => {
    vi.mocked(lessonNotes.createClassLessonNote).mockResolvedValue({
      id: "n1",
    } as lessonNotes.ClassLessonNoteView);
    const proposal = await propose("draft_lesson_note", {
      class_id: MATHS,
      topic: "Fractions",
      objectives: ["Add fractions", " "],
      steps: [{ title: "Start", teacher: "Explains", learners: "Listen" }],
    });
    await proposal.save("");
    expect(lessonNotes.createClassLessonNote).toHaveBeenCalledWith(
      MATHS,
      expect.objectContaining({
        topic: "Fractions",
        sessionDate: null,
        aiGenerated: true,
        content: expect.objectContaining({
          mode: "STRUCTURED",
          objectives: ["Add fractions"],
          presentation: [
            { label: "Start", teacherActivity: "Explains", learnerActivity: "Listen" },
          ],
        }),
      }),
    );
    expect(lessonNotes.publishClassLessonNote).not.toHaveBeenCalled();
    expect(openPath).toHaveBeenCalledWith(`/tutor/lesson-notes/${MATHS}/n1`);
  });
});
