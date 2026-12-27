import { type MessageCategory, startThreads } from "@/api/communication";
import { listClassRoster, listMyClasses } from "@/api/me";
import { can } from "@/auth/permissions";
import type { DoContext } from "@/features/agent/doTools/records";
import type { AgentTool, Proposal } from "@/features/agent/runAgent";
import {
  type Args,
  choice,
  flag,
  ids,
  optionalChoice,
  optionalFlag,
  optionalIds,
  requiredId,
  requiredText,
  schema,
  sentenceList,
  text,
  ToolError,
} from "@/features/agent/toolArgs";
import { categoryLabel, MESSAGE_CATEGORIES } from "@/features/communication/messageCategory";
import { todayIso } from "@/utils/date";

export const MAX_MESSAGE_LENGTH = 4_000;
const CATEGORIES = MESSAGE_CATEGORIES.map((category) => category.value);

export function messageTools({ role, scope, communication }: DoContext): AgentTool[] {
  if (!can.composeMessages(role, scope, communication)) {
    return [];
  }
  return [
    {
      name: "message_parents",
      description:
        "Propose a message to the guardians of pupils in a classroom where the user is class teacher. Write the message for them; they can edit it before it is sent. Give student_ids, or whole_class true.",
      parameters: schema(
        {
          classroom_id: text("From my_classes"),
          student_ids: ids("From find_in_my_classes"),
          whole_class: flag("True to message every pupil's guardians"),
          category: choice(CATEGORIES, "Defaults to GENERAL"),
          message: text("The full message, ready to send"),
        },
        ["classroom_id", "message"],
      ),
      propose: proposeMessage,
    },
  ];
}

async function proposeMessage(args: Args): Promise<Proposal> {
  const classroomId = requiredId(args, "classroom_id");
  const wholeClass = optionalFlag(args, "whole_class") ?? false;
  const studentIds = optionalIds(args, "student_ids") ?? [];
  const category: MessageCategory = optionalChoice(args, "category", CATEGORIES) ?? "GENERAL";
  const body = requiredText(args, "message", MAX_MESSAGE_LENGTH);
  if (wholeClass === studentIds.length > 0) {
    throw new ToolError("Give either student_ids or whole_class, not both.");
  }
  const [rooms, roster] = await Promise.all([listMyClasses(), listClassRoster(classroomId)]);
  const classroom = rooms.find((room) => room.classId === classroomId && room.isClassTeacher);
  if (!classroom) {
    throw new ToolError(
      "The user can only message guardians of a classroom they are class teacher of.",
    );
  }
  const pupils = wholeClass
    ? roster
    : studentIds.map((id) => {
        const pupil = roster.find((candidate) => candidate.studentId === id);
        if (!pupil) {
          throw new ToolError(`Pupil ${id} is not in ${classroom.className}.`);
        }
        return pupil;
      });
  if (pupils.length === 0) {
    throw new ToolError(`${classroom.className} has no pupils.`);
  }
  const nameOf = (id: string) => pupils.find((pupil) => pupil.studentId === id)?.fullName ?? "";

  return {
    title: "Message guardians",
    rows: [
      { label: "Classroom", after: classroom.className },
      {
        label: `Guardians of (${pupils.length})`,
        after: sentenceList(pupils.map((pupil) => pupil.fullName)),
      },
      { label: "Category", after: categoryLabel(category) },
    ],
    notes: [
      "Guardians will see this in KDLMS and may also be emailed.",
      ...(pupils.length > 1 ? ["Each family sees only their own copy."] : []),
    ],
    text: body,
    confirmLabel: "Send",
    save: async (edited) => {
      if (!edited) {
        throw new ToolError("The message was empty.");
      }
      const { outcomes } = await startThreads(
        classroomId,
        todayIso(),
        category,
        edited,
        pupils.map((pupil) => pupil.studentId),
      );
      const failed = outcomes.filter((outcome) => !outcome.success);
      const reasons = failed
        .map(({ studentId, message }) => `${nameOf(studentId)}: ${message ?? "not sent"}`)
        .join(" ");
      if (failed.length === outcomes.length) {
        throw new ToolError(reasons || "Nothing was sent.");
      }
      const sent = outcomes.length - failed.length;
      return {
        message:
          failed.length > 0
            ? `Sent for ${sent} of ${outcomes.length} pupils. Not sent: ${reasons}`
            : `Sent for ${sent} ${sent === 1 ? "pupil" : "pupils"}.`,
      };
    },
  };
}
