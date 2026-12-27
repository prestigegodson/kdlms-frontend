import { announceToClass } from "@/api/classMessages";
import { createClassQuiz, saveClassQuizQuestions } from "@/api/classTakeHomeQuizzes";
import { getErrorMessage } from "@/api/client";
import { getClassRoster } from "@/api/learners";
import { createClassLessonNote, type LessonNoteContentView } from "@/api/lessonNotes";
import type { QuestionCommand } from "@/api/takeHomeQuizzes";
import { can } from "@/auth/permissions";
import { MAX_MESSAGE_LENGTH } from "@/features/agent/doTools/messages";
import type { DoContext } from "@/features/agent/doTools/records";
import { classFor } from "@/features/agent/doTools/tutorRecords";
import type { AgentTool, Proposal } from "@/features/agent/runAgent";
import {
  type Args,
  choice,
  flag,
  number,
  objects,
  optionalChoice,
  optionalDate,
  optionalFlag,
  optionalNumber,
  optionalObjects,
  optionalText,
  optionalTexts,
  required,
  requiredText,
  schema,
  sentenceList,
  text,
  texts,
  ToolError,
} from "@/features/agent/toolArgs";
import type { OpenPath } from "@/features/agent/useOpenPath";
import { textToInlineHtml } from "@/features/lessonNotes/components/lessonNoteContentToHtml";
import type { CardRow } from "@/stores/agentStore";
import { addDaysIso, formatInstant, formatLongDate, todayIso, toInstant } from "@/utils/date";

/** An Agent reply is capped at 2,048 tokens, and more questions than this may not fit. */
const MAX_QUESTIONS = 10;
const MAX_OPTIONS = 8;
const MAX_PROMPT = 1_000;
const MAX_OPTION = 300;
const MAX_QUIZ_MINUTES = 600;

/** Backend limits (LessonNoteContentValidator). */
const MAX_SHORT = 200;
const MAX_LONG = 4_000;
const MAX_ITEMS = 30;
const MAX_ITEM = 500;

const QUESTION_TYPES = ["SINGLE_CHOICE", "MULTI_CHOICE", "FILL_IN_THE_GAP"] as const;
const TYPE_LABELS: Record<(typeof QUESTION_TYPES)[number], string> = {
  SINGLE_CHOICE: "Single choice",
  MULTI_CHOICE: "Multiple choice",
  FILL_IN_THE_GAP: "Fill in the gap",
};

const LEAVES_PAGE = "This opens the draft, so save any other work on this page first.";

export function tutorContentTools({ role, plan, openPath }: DoContext): AgentTool[] {
  const tools: AgentTool[] = [];
  if (can.announceToClass(role) && can.viewClassMessages(role, plan?.communication ?? false)) {
    tools.push({
      name: "announce_to_class",
      description:
        "Propose an announcement to everyone in a class. Write it for the tutor; they can edit it before it is sent.",
      parameters: schema(
        {
          class_id: text("From list_my_classes"),
          message: text("The full announcement, ready to send"),
        },
        ["class_id", "message"],
      ),
      propose: proposeAnnouncement,
    });
  }
  if (can.authorClassQuizzes(role, plan?.takeHomeQuiz ?? false)) {
    tools.push({
      name: "draft_quiz",
      description: `Propose a draft quiz with at most ${MAX_QUESTIONS} questions, which you write, on any topic the tutor asks for. It is saved as a draft and opened for the tutor to check and publish.`,
      parameters: schema(
        {
          class_id: text("From list_my_classes"),
          title: text("Quiz title"),
          instructions: text("Instructions for learners"),
          opens_on: text("YYYY-MM-DD. Defaults to tomorrow"),
          closes_on: text("YYYY-MM-DD. Defaults to a week after it opens"),
          minutes: number("Time limit. Leave out for an untimed quiz"),
          questions: objects(
            schema(
              {
                type: choice(QUESTION_TYPES, "Kind of question"),
                prompt: text("The question. Write maths as LaTeX between \\( and \\)"),
                points: number("Defaults to 1"),
                options: objects(
                  schema({ text: text("Option"), correct: flag("True if right") }, [
                    "text",
                    "correct",
                  ]),
                  "For choice questions",
                ),
                answer: text("The one expected answer, for FILL_IN_THE_GAP"),
              },
              ["type", "prompt"],
            ),
            "The questions, in order",
          ),
        },
        ["class_id", "title", "questions"],
      ),
      propose: (args) => proposeQuiz(args, openPath),
    });
  }
  if (can.authorClassLessonNotes(role, plan?.lessonNotes ?? false)) {
    tools.push({
      name: "draft_lesson_note",
      description:
        "Propose a draft lesson note, which you write, on any topic the tutor asks for, even one unrelated to the class. It is saved as a draft and opened for the tutor to check and publish.",
      parameters: schema(
        {
          class_id: text("From list_my_classes"),
          topic: text("Topic"),
          session_date: text("YYYY-MM-DD, if it is for one day"),
          sub_topic: text("Sub-topic"),
          duration: text("Such as 40 minutes"),
          average_age: text("Average age of learners"),
          objectives: texts("What learners will be able to do"),
          entry_behaviour: text("What learners already know, in one sentence"),
          materials: texts("Instructional materials"),
          references: texts("Only ones the user gave. Never invent any"),
          steps: objects(
            schema(
              {
                title: text("Step name"),
                teacher: text("What the teacher does"),
                learners: text("What learners do"),
              },
              ["title", "teacher", "learners"],
            ),
            "The lesson's steps, in order",
          ),
          evaluation: text("How learning is checked"),
          conclusion: text("Conclusion"),
          assignment: text("Assignment"),
        },
        ["class_id", "topic", "objectives", "steps"],
      ),
      propose: (args) => proposeLessonNote(args, openPath),
    });
  }
  return tools;
}

async function proposeAnnouncement(args: Args): Promise<Proposal> {
  const body = requiredText(args, "message", MAX_MESSAGE_LENGTH);
  const virtualClass = await classFor(args);
  const { learners } = await getClassRoster(virtualClass.id);
  // The server leaves out anyone beyond the plan's class size.
  const reached = learners.filter((learner) => !learner.overLimit);
  const missed = learners.length - reached.length;
  if (reached.length === 0) {
    throw new ToolError(`${virtualClass.name} has no learners to announce to.`);
  }
  return {
    title: "Announce to class",
    rows: [
      { label: "Class", after: virtualClass.name },
      {
        label: `Learners (${reached.length})`,
        after: sentenceList(reached.map(({ firstName, lastName }) => `${firstName} ${lastName}`)),
      },
    ],
    notes: [
      "Each learner, or their guardian, gets their own copy by email and in their messages.",
      ...(missed > 0 ? [`${missed} beyond your plan's class size will not get it.`] : []),
    ],
    text: body,
    confirmLabel: "Send",
    save: async (edited) => {
      if (!edited) {
        throw new ToolError("The announcement was empty.");
      }
      const { delivered } = await announceToClass(virtualClass.id, edited);
      return { message: `Sent to ${delivered} ${delivered === 1 ? "learner" : "learners"}.` };
    },
  };
}

async function proposeQuiz(args: Args, openPath: OpenPath): Promise<Proposal> {
  const title = requiredText(args, "title", MAX_SHORT);
  const instructions = optionalText(args, "instructions", MAX_LONG) ?? null;
  const minutes = optionalNumber(args, "minutes", 1, MAX_QUIZ_MINUTES);
  if (minutes !== undefined && !Number.isInteger(minutes)) {
    throw new ToolError("minutes must be a whole number.");
  }
  const questions = optionalObjects(args, "questions", MAX_QUESTIONS).map(readQuestion);
  if (questions.length === 0) {
    throw new ToolError("questions is empty.");
  }
  // Whole days, not "an hour from now": the card is worked out again on Confirm and must match.
  const opensOn = optionalDate(args, "opens_on") ?? addDaysIso(todayIso(), 1);
  const closesOn = optionalDate(args, "closes_on") ?? addDaysIso(opensOn, 7);
  if (closesOn < opensOn) {
    throw new ToolError("closes_on is before opens_on.");
  }
  const opensAt = required(toInstant(opensOn, "08:00") ?? undefined, "opens_on");
  const closesAt = required(toInstant(closesOn, "23:59") ?? undefined, "closes_on");
  const virtualClass = await classFor(args);

  return {
    title: "Draft quiz",
    rows: [
      { label: "Class", after: virtualClass.name },
      { label: "Title", after: title },
      ...(instructions ? [{ label: "Instructions", after: instructions }] : []),
      { label: "Opens", after: formatInstant(opensAt) },
      { label: "Closes", after: formatInstant(closesAt) },
      { label: "Time limit", after: minutes ? `${minutes} minutes` : "None" },
      ...questions.map(({ row }, index) => ({ ...row, label: `${index + 1}. ${row.label}` })),
    ],
    notes: ["Learners can't see it until you publish it.", LEAVES_PAGE],
    confirmLabel: "Save draft",
    save: async () => {
      const quiz = await createClassQuiz(virtualClass.id, {
        title,
        instructions,
        timed: minutes !== undefined,
        durationMinutes: minutes ?? null,
        pauseTimerOnLeave: false,
        opensAt,
        closesAt,
        revealResultsOnSubmit: false,
        shuffleQuestions: false,
        shuffleChoices: false,
        themeId: null,
        themePreset: null,
      });
      const editor = `/tutor/quizzes/${virtualClass.id}/${quiz.id}`;
      try {
        await saveClassQuizQuestions(
          virtualClass.id,
          quiz.id,
          questions.map(({ command }) => command),
        );
      } catch (error) {
        // The quiz exists now, so this must not read as a failure and be tried again.
        void openPath(editor, { keepPanel: true });
        const reason = getErrorMessage(error, "Check it in the editor.");
        return {
          message: `The draft "${title}" was created, but its questions may not have been saved. ${reason}`,
        };
      }
      void openPath(editor);
      return { message: `The draft "${title}" was saved and opened.` };
    },
  };
}

/** One question, held to the same rules as publishing (TakeHomeQuizValidator). */
function readQuestion(args: Args, index: number): { row: CardRow; command: QuestionCommand } {
  const which = `Question ${index + 1}`;
  const type = required(optionalChoice(args, "type", QUESTION_TYPES), "type");
  const prompt = requiredText(args, "prompt", MAX_PROMPT);
  const points = optionalNumber(args, "points", 0.5, 100) ?? 1;
  const gap = type === "FILL_IN_THE_GAP";
  const options = gap
    ? []
    : optionalObjects(args, "options", MAX_OPTIONS).map((option) => ({
        label: requiredText(option, "text", MAX_OPTION),
        correct: optionalFlag(option, "correct") ?? false,
      }));
  const answers = gap
    ? [requiredText(args, "answer", MAX_OPTION)]
    : options.filter((option) => option.correct).map((option) => option.label);
  if (!gap && options.length < 2) {
    throw new ToolError(`${which} needs at least two options.`);
  }
  if (type === "SINGLE_CHOICE" && answers.length !== 1) {
    throw new ToolError(`${which} must have exactly one correct option.`);
  }
  if (type === "MULTI_CHOICE" && answers.length === 0) {
    throw new ToolError(`${which} needs at least one correct option.`);
  }
  return {
    row: {
      label: `${TYPE_LABELS[type]}, ${points} ${points === 1 ? "point" : "points"}`,
      after: [
        prompt,
        ...(gap ? [] : [`Options: ${options.map((option) => option.label).join("; ")}.`]),
        `Answer: ${answers.join("; ")}`,
      ].join(" "),
    },
    command: {
      id: null,
      questionType: type,
      // Prompts and options are stored as HTML.
      prompt: `<p>${textToInlineHtml(prompt)}</p>`,
      points,
      options: options.map(({ label, correct }) => ({
        id: null,
        label: textToInlineHtml(label),
        correct,
      })),
      answerKeys: gap ? [{ id: null, expectedAnswer: answers[0] }] : [],
    },
  };
}

async function proposeLessonNote(args: Args, openPath: OpenPath): Promise<Proposal> {
  const topic = requiredText(args, "topic", MAX_SHORT);
  const sessionDate = optionalDate(args, "session_date") ?? null;
  const short = (key: string) => optionalText(args, key, MAX_SHORT) ?? null;
  const long = (key: string) => optionalText(args, key, MAX_LONG) ?? null;
  const items = (key: string) => optionalTexts(args, key, MAX_ITEMS, MAX_ITEM);
  const content: LessonNoteContentView = {
    mode: "STRUCTURED",
    body: null,
    subTopic: short("sub_topic"),
    duration: short("duration"),
    averageAge: short("average_age"),
    objectives: items("objectives"),
    entryBehaviour: short("entry_behaviour"),
    instructionalMaterials: items("materials"),
    references: items("references"),
    presentation: optionalObjects(args, "steps", MAX_ITEMS).map((step) => ({
      label: requiredText(step, "title", MAX_SHORT),
      teacherActivity: optionalText(step, "teacher", MAX_LONG) ?? "",
      learnerActivity: optionalText(step, "learners", MAX_LONG) ?? "",
    })),
    evaluation: long("evaluation"),
    conclusion: long("conclusion"),
    assignment: long("assignment"),
  };
  const virtualClass = await classFor(args);
  const row = (label: string, after: string | null): CardRow[] => (after ? [{ label, after }] : []);
  return {
    title: "Draft lesson note",
    rows: [
      { label: "Class", after: virtualClass.name },
      { label: "Topic", after: topic },
      ...row("Session date", sessionDate && formatLongDate(sessionDate)),
      ...row("Sub-topic", content.subTopic),
      ...row("Duration", content.duration),
      ...row("Average age", content.averageAge),
      ...row("Objectives", content.objectives.join("; ")),
      ...row("Entry behaviour", content.entryBehaviour),
      ...row("Materials", content.instructionalMaterials.join("; ")),
      ...row("References", content.references.join("; ")),
      ...row("Steps", content.presentation.map((step) => step.label).join("; ")),
      ...row("Evaluation", content.evaluation),
      ...row("Conclusion", content.conclusion),
      ...row("Assignment", content.assignment),
    ],
    notes: ["Learners can't see it until you publish it.", LEAVES_PAGE],
    confirmLabel: "Save draft",
    save: async () => {
      const note = await createClassLessonNote(virtualClass.id, {
        sessionDate,
        topic,
        content,
        aiGenerated: true,
      });
      void openPath(`/tutor/lesson-notes/${virtualClass.id}/${note.id}`);
      return { message: `The draft "${topic}" was saved and opened.` };
    },
  };
}
