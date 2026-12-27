import {
  addOneOffSession,
  createVirtualClass,
  listVirtualClasses,
  type MeetingMode,
  rescheduleSession,
  updateVirtualClass,
  type VirtualClassInput,
} from "@/api/virtualClasses";
import { can } from "@/auth/permissions";
import { changedRows } from "@/features/agent/doTools/fees";
import type { DoContext } from "@/features/agent/doTools/records";
import {
  classFor,
  openClass,
  sessionTime,
  todayIn,
  upcomingSession,
  zoneOf,
} from "@/features/agent/doTools/tutorRecords";
import type { AgentTool, Proposal } from "@/features/agent/runAgent";
import {
  type Args,
  choice,
  number,
  optionalChoice,
  optionalDate,
  optionalNumber,
  optionalText,
  optionalTime,
  required,
  requiredDate,
  requiredId,
  requiredText,
  schema,
  text,
  ToolError,
} from "@/features/agent/toolArgs";
import {
  MAX_MEETING_URL_LENGTH,
  meetingLabel,
  meetingLinkError,
  meetingProviderOf,
} from "@/features/virtualclass/meeting/meetingLink";
import {
  dateInZone,
  MAX_DURATION,
  MIN_DURATION,
  minutesBetween,
  timeInZone,
} from "@/features/virtualclass/scheduleUtils";
import { formatLongDate } from "@/utils/date";

const MAX_NAME = 120;
const MAX_DESCRIPTION = 2_000;

const MEETINGS = ["PLATFORM", "LINK", "ONE_ON_ONE"] as const;
const MEETING_MODES: Record<(typeof MEETINGS)[number], MeetingMode> = {
  PLATFORM: "PLATFORM",
  LINK: "EXTERNAL",
  ONE_ON_ONE: "DIRECT",
};

export function tutorClassTools({ role, plan }: DoContext): AgentTool[] {
  if (!can.manageVirtualClasses(role)) {
    return [];
  }
  return [
    {
      name: "create_class",
      description:
        "Propose a new class. Its repeating weekly schedule is set afterwards on the class's page, not here.",
      parameters: schema(
        {
          name: text("Class name"),
          subject: text("Such as Mathematics or Piano"),
          description: text("What the class is about"),
          start_date: text("YYYY-MM-DD. Defaults to today"),
          end_date: text("YYYY-MM-DD. Leave out for no end date"),
          meeting: choice(
            MEETINGS,
            "Where sessions are held: KDLMS's own video room, a Google Meet or Zoom link, or one-on-one video for a single learner. Defaults to the video room if the plan has it",
          ),
          meeting_link: text("The Google Meet or Zoom link, only from the user"),
        },
        ["name"],
      ),
      propose: (args) => proposeClass(args, plan?.directVideo ?? false),
    },
    {
      name: "update_class",
      description:
        "Propose changes to a class's details. Pass only what should change. Its weekly schedule and meeting link are changed on the class's page.",
      parameters: schema(
        {
          class_id: text("From list_my_classes"),
          name: text("New name"),
          subject: text("New subject"),
          description: text("New description"),
          start_date: text("YYYY-MM-DD"),
          end_date: text("YYYY-MM-DD"),
        },
        ["class_id"],
      ),
      propose: proposeClassUpdate,
    },
    {
      name: "add_session",
      description:
        "Propose one extra session for a class, in the tutor's time zone. Ask for the date, time and length if not given.",
      parameters: schema(
        {
          class_id: text("From list_my_classes"),
          date: text("YYYY-MM-DD"),
          start_time: text("HH:mm, 24-hour"),
          minutes: number("Length in minutes"),
        },
        ["class_id", "date", "start_time", "minutes"],
      ),
      propose: proposeSession,
    },
    {
      name: "reschedule_session",
      description:
        "Propose moving one session, in the tutor's time zone. Pass only what should change. The rest of the weekly schedule stays the same.",
      parameters: schema(
        {
          session_id: text("From upcoming_sessions"),
          date: text("YYYY-MM-DD"),
          start_time: text("HH:mm, 24-hour"),
          minutes: number("Length in minutes"),
        },
        ["session_id"],
      ),
      propose: proposeReschedule,
    },
  ];
}

function optionalMinutes(args: Args): number | undefined {
  const minutes = optionalNumber(args, "minutes", MIN_DURATION, MAX_DURATION);
  if (minutes !== undefined && !Number.isInteger(minutes)) {
    throw new ToolError("minutes must be a whole number.");
  }
  return minutes;
}

function requireDatesInOrder({ startDate, endDate }: VirtualClassInput): void {
  if (endDate && endDate < startDate) {
    throw new ToolError("The end date is before the start date.");
  }
}

async function proposeClass(args: Args, directVideo: boolean): Promise<Proposal> {
  const name = requiredText(args, "name", MAX_NAME);
  const link = optionalText(args, "meeting_link", MAX_MEETING_URL_LENGTH);
  const mine = await listVirtualClasses();
  const { maxClasses, activeCount, platformVideo } = mine;
  if (maxClasses != null && activeCount >= maxClasses) {
    throw new ToolError(
      `The plan allows ${maxClasses} active ${maxClasses === 1 ? "class" : "classes"}, all in use. Archive a class or upgrade the plan to add another.`,
    );
  }
  const meetingMode =
    MEETING_MODES[
      optionalChoice(args, "meeting", MEETINGS) ?? (platformVideo && !link ? "PLATFORM" : "LINK")
    ];
  if (meetingMode === "PLATFORM" && !platformVideo) {
    throw new ToolError(
      "The plan doesn't include Platform Video Conferencing. Ask for a Google Meet or Zoom link.",
    );
  }
  if (meetingMode === "DIRECT" && !directVideo) {
    throw new ToolError("One-on-one video is not available.");
  }
  const linkError = meetingMode === "EXTERNAL" ? meetingLinkError(link ?? "") : null;
  if (linkError) {
    throw new ToolError(linkError);
  }
  const input: VirtualClassInput = {
    name,
    subjectLabel: optionalText(args, "subject", MAX_NAME) ?? null,
    description: optionalText(args, "description", MAX_DESCRIPTION) ?? null,
    startDate: optionalDate(args, "start_date") ?? todayIn(zoneOf(mine)),
    endDate: optionalDate(args, "end_date") ?? null,
    meetingMode,
    meetingUrl: meetingMode === "EXTERNAL" ? (link ?? null) : null,
  };
  requireDatesInOrder(input);
  return {
    title: "Create class",
    rows: [
      { label: "Name", after: input.name },
      ...(input.subjectLabel ? [{ label: "Subject", after: input.subjectLabel }] : []),
      ...(input.description ? [{ label: "Description", after: input.description }] : []),
      { label: "Starts on", after: formatLongDate(input.startDate) },
      { label: "Ends on", after: input.endDate ? formatLongDate(input.endDate) : "No end date" },
      {
        label: "Held on",
        after: meetingLabel(meetingMode, meetingProviderOf(input.meetingUrl ?? "")),
      },
      ...(input.meetingUrl ? [{ label: "Meeting link", after: input.meetingUrl }] : []),
    ],
    notes: ["Set its weekly schedule on the class's page afterwards."],
    confirmLabel: "Create class",
    save: async () => {
      const created = await createVirtualClass(input);
      return { message: `${created.name} was created.`, forModel: `class_id: ${created.id}` };
    },
  };
}

async function proposeClassUpdate(args: Args): Promise<Proposal> {
  const current = await classFor(args);
  const input: VirtualClassInput = {
    name: optionalText(args, "name", MAX_NAME) ?? current.name,
    subjectLabel: optionalText(args, "subject", MAX_NAME) ?? current.subjectLabel ?? null,
    description: optionalText(args, "description", MAX_DESCRIPTION) ?? current.description ?? null,
    startDate: optionalDate(args, "start_date") ?? current.startDate,
    endDate: optionalDate(args, "end_date") ?? current.endDate ?? null,
    // Not something the Agent changes, but the save replaces everything.
    meetingMode: current.meetingMode,
    meetingUrl: current.meetingUrl ?? null,
  };
  requireDatesInOrder(input);
  const datesChange =
    input.startDate !== current.startDate || input.endDate !== (current.endDate ?? null);
  return {
    title: `Change class: ${current.name}`,
    rows: changedRows([
      ["Name", current.name, input.name],
      ["Subject", current.subjectLabel ?? "", input.subjectLabel ?? ""],
      ["Description", current.description ?? "", input.description ?? ""],
      ["Starts on", formatLongDate(current.startDate), formatLongDate(input.startDate)],
      [
        "Ends on",
        current.endDate ? formatLongDate(current.endDate) : "No end date",
        input.endDate ? formatLongDate(input.endDate) : "No end date",
      ],
    ]),
    notes: datesChange
      ? ["Sessions from the weekly schedule will be added or removed to fit the new dates."]
      : [],
    confirmLabel: "Confirm",
    save: async () => {
      const saved = await updateVirtualClass(current.id, input);
      return { message: `${saved.name} was changed.` };
    },
  };
}

async function proposeSession(args: Args): Promise<Proposal> {
  const classId = requiredId(args, "class_id");
  const date = requiredDate(args, "date");
  const startTime = required(optionalTime(args, "start_time"), "start_time");
  const durationMinutes = required(optionalMinutes(args), "minutes");
  const mine = await listVirtualClasses();
  const virtualClass = openClass(mine, classId);
  const when = sessionTime(date, startTime, durationMinutes);
  return {
    title: "Add session",
    rows: [
      { label: "Class", after: virtualClass.name },
      { label: "When", after: when },
      { label: "Time zone", after: zoneOf(mine) },
      {
        label: "Held on",
        after: virtualClass.meetingUnavailable
          ? "Meeting link not yet provided"
          : meetingLabel(virtualClass.meetingMode, virtualClass.meetingProvider),
      },
    ],
    notes: ["Learners are not emailed now. They will see it with their other sessions."],
    confirmLabel: "Add session",
    save: async () => {
      const added = await addOneOffSession(virtualClass.id, { date, startTime, durationMinutes });
      return {
        message: `A session was added to ${virtualClass.name}: ${when}.`,
        forModel: `session_id: ${added.id}`,
      };
    },
  };
}

async function proposeReschedule(args: Args): Promise<Proposal> {
  const sessionId = requiredId(args, "session_id");
  const zone = zoneOf(await listVirtualClasses());
  const session = await upcomingSession(sessionId, zone);
  const current = {
    date: dateInZone(session.scheduledStart, zone),
    startTime: timeInZone(session.scheduledStart, zone),
    durationMinutes: minutesBetween(session.scheduledStart, session.scheduledEnd),
  };
  const input = {
    date: optionalDate(args, "date") ?? current.date,
    startTime: optionalTime(args, "start_time") ?? current.startTime,
    durationMinutes: optionalMinutes(args) ?? current.durationMinutes,
  };
  const after = sessionTime(input.date, input.startTime, input.durationMinutes);
  return {
    title: "Reschedule session",
    rows: [
      { label: "Class", after: session.className },
      ...changedRows([
        ["When", sessionTime(current.date, current.startTime, current.durationMinutes), after],
      ]),
      { label: "Time zone", after: zone },
    ],
    notes: ["Learners in this class, or their guardians, will be emailed the new time."],
    confirmLabel: "Reschedule",
    save: async () => {
      await rescheduleSession(session.id, input);
      return { message: `The ${session.className} session is now ${after}.` };
    },
  };
}
