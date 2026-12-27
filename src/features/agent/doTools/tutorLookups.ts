import { listJoinRequests } from "@/api/joinRequests";
import { listLearners } from "@/api/learners";
import { listOccurrences, listVirtualClasses } from "@/api/virtualClasses";
import { can } from "@/auth/permissions";
import type { DoContext } from "@/features/agent/doTools/records";
import { todayIn, zoneLine, zoneOf } from "@/features/agent/doTools/tutorRecords";
import type { AgentTool } from "@/features/agent/runAgent";
import {
  type Args,
  everyPage,
  line,
  list,
  maskEmail,
  matches,
  optionalDate,
  optionalId,
  optionalText,
  PAGE_SIZE,
  schema,
  text,
} from "@/features/agent/toolArgs";
import { meetingLabel } from "@/features/virtualclass/meeting/meetingLink";
import {
  addDays,
  dateInZone,
  minutesBetween,
  scheduleSummary,
  timeInZone,
} from "@/features/virtualclass/scheduleUtils";

const DEFAULT_DAYS = 14;
const REQUEST_MESSAGE_LENGTH = 300;

/** Built field by field, like the school look-ups. Meeting links, phones and login ids stay here. */
export function tutorLookupTools({ role }: DoContext): AgentTool[] {
  const tools: AgentTool[] = [];
  if (can.manageVirtualClasses(role)) {
    tools.push(
      {
        name: "list_my_classes",
        description:
          "List the tutor's classes, their weekly schedules, time zone and today's date.",
        parameters: schema({}),
        run: listClasses,
      },
      {
        name: "upcoming_sessions",
        description:
          "List sessions with their dates and times. Covers the next 14 days unless given dates, at most 62 days at once.",
        parameters: schema({
          class_id: text("Only this class, from list_my_classes"),
          from_date: text("YYYY-MM-DD. Defaults to today"),
          to_date: text("YYYY-MM-DD"),
        }),
        run: listSessions,
      },
    );
  }
  if (can.manageLearners(role)) {
    tools.push({
      name: "find_learner",
      description: "Find the tutor's learners by name, by class, or both.",
      parameters: schema({
        search: text("Part or all of a name"),
        class_id: text("Only learners in this class, from list_my_classes"),
      }),
      run: findLearners,
    });
  }
  if (can.manageJoinRequests(role)) {
    tools.push({
      name: "list_join_requests",
      description: "List people waiting for an answer after asking to join from the public page.",
      parameters: schema({}),
      run: pendingRequests,
    });
  }
  return tools;
}

async function listClasses(): Promise<string> {
  const { classes, timezone, maxClasses, activeCount } = await listVirtualClasses();
  const lines = classes.map((item) =>
    line({
      class_id: item.id,
      name: item.name,
      subject: item.subjectLabel,
      status:
        item.status === "ARCHIVED"
          ? "archived"
          : item.overLimit
            ? "read-only, beyond the plan's class limit"
            : "active",
      starts: item.startDate,
      ends: item.endDate,
      weekly_schedule: scheduleSummary(item.slots) || "none",
      held_on: meetingLabel(item.meetingMode, item.meetingProvider),
    }),
  );
  return [
    timezone ? zoneLine(timezone) : "No time zone is set. It is chosen on the Profile page.",
    `Active classes: ${activeCount} of ${maxClasses ?? "unlimited"}.`,
    list(lines, "There are no classes yet."),
  ].join("\n");
}

async function listSessions(args: Args): Promise<string> {
  const classId = optionalId(args, "class_id");
  const zone = zoneOf(await listVirtualClasses());
  const from = optionalDate(args, "from_date") ?? todayIn(zone);
  const to = optionalDate(args, "to_date") ?? addDays(from, DEFAULT_DAYS - 1);
  const { occurrences } = await listOccurrences(from, to, classId);
  const lines = occurrences.map((session) =>
    line({
      session_id: session.id,
      class: session.className,
      date: dateInZone(session.scheduledStart, zone),
      start: timeInZone(session.scheduledStart, zone),
      minutes: minutesBetween(session.scheduledStart, session.scheduledEnd),
      status: session.status.toLowerCase(),
      can_change: session.editable,
    }),
  );
  return `${zoneLine(zone)}\nSessions from ${from} to ${to}:\n${list(lines, "None.")}`;
}

async function findLearners(args: Args): Promise<string> {
  const search = optionalText(args, "search");
  const classId = optionalId(args, "class_id");
  const { learners } = await listLearners();
  const lines = learners
    .filter((learner) => matches(search, learner.firstName, learner.lastName))
    .filter((learner) => !classId || learner.classes.some(({ id }) => id === classId))
    .map((learner) =>
      line({
        learner_id: learner.id,
        name: `${learner.firstName} ${learner.lastName}`,
        type: learner.minor ? "child" : "adult",
        [learner.minor ? "guardian_email" : "email"]: learner.email && maskEmail(learner.email),
        status: learner.status.toLowerCase().replace("_", " "),
        classes: learner.classes.map(({ name }) => name).join(", ") || "none",
      }),
    );
  return list(lines, "No learner matches.");
}

async function pendingRequests(): Promise<string> {
  const requests = await everyPage((page) => listJoinRequests("PENDING", page, PAGE_SIZE));
  const lines = requests.map((request) =>
    line({
      request_id: request.id,
      name: request.name,
      email: maskEmail(request.email),
      asked_on: request.updatedAt.slice(0, 10),
      message: request.message?.slice(0, REQUEST_MESSAGE_LENGTH),
    }),
  );
  return list(lines, "There are no pending join requests.");
}
