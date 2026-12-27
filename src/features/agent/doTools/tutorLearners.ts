import {
  dismissJoinRequest,
  type JoinRequest,
  listJoinRequests,
  markJoinRequestAdded,
} from "@/api/joinRequests";
import { addLearner, enrollLearners, listLearners } from "@/api/learners";
import { listVirtualClasses } from "@/api/virtualClasses";
import { can } from "@/auth/permissions";
import type { DoContext } from "@/features/agent/doTools/records";
import { classFor, openClass } from "@/features/agent/doTools/tutorRecords";
import type { AgentTool, Proposal } from "@/features/agent/runAgent";
import {
  type Args,
  everyPage,
  flag,
  ids,
  optionalFlag,
  optionalIds,
  optionalText,
  PAGE_SIZE,
  required,
  requiredEmail,
  requiredId,
  requiredIds,
  requiredText,
  schema,
  sentenceList,
  text,
  ToolError,
} from "@/features/agent/toolArgs";
import { splitName } from "@/features/creators/publicProfile";
import { useJoinRequestsPendingStore } from "@/stores/joinRequestsPendingStore";

const MAX_NAME = 100;
const IS_CHILD = flag("True if under 18, false for an adult. Always ask, never guess");
const CLASS_IDS = ids("Classes to enroll them in, from list_my_classes");

export function tutorLearnerTools({ role }: DoContext): AgentTool[] {
  const tools: AgentTool[] = [];
  if (can.manageLearners(role)) {
    tools.push(
      {
        name: "add_learner",
        description:
          "Propose a new learner. Use find_learner first to check they are not already added. For someone on list_join_requests use accept_join_request instead.",
        parameters: schema(
          {
            first_name: text("First name"),
            last_name: text("Last name"),
            is_child: IS_CHILD,
            email: text(
              "The adult's own email, or the child's guardian's. Not used for a child if the plan has no guardian access",
            ),
            class_ids: CLASS_IDS,
          },
          ["first_name", "last_name", "is_child"],
        ),
        propose: (args) =>
          proposeLearner(args, {
            title: "Add learner",
            firstName: requiredText(args, "first_name", MAX_NAME),
            lastName: requiredText(args, "last_name", MAX_NAME),
            email: () => requiredEmail(args, "email"),
          }),
      },
      {
        name: "enroll_learner",
        description: "Propose enrolling existing learners in a class.",
        parameters: schema(
          {
            class_id: text("From list_my_classes"),
            learner_ids: ids("From find_learner"),
          },
          ["class_id", "learner_ids"],
        ),
        propose: proposeEnrollment,
      },
    );
  }
  if (can.manageJoinRequests(role)) {
    tools.push(
      {
        name: "accept_join_request",
        description:
          "Propose adding someone who asked to join as a learner. Their email comes from the request.",
        parameters: schema(
          {
            request_id: text("From list_join_requests"),
            is_child: IS_CHILD,
            first_name: text("Only if the name on the request is wrong or belongs to a parent"),
            last_name: text("Only if the request has none or it is wrong"),
            class_ids: CLASS_IDS,
          },
          ["request_id", "is_child"],
        ),
        propose: proposeAccept,
      },
      {
        name: "decline_join_request",
        description: "Propose dismissing a join request.",
        parameters: schema({ request_id: text("From list_join_requests") }, ["request_id"]),
        propose: proposeDecline,
      },
    );
  }
  return tools;
}

interface NewLearner {
  title: string;
  firstName: string;
  lastName: string;
  /** Called only when the plan and the learner's age mean an email is used. */
  email: () => string;
}

async function proposeLearner(args: Args, learner: NewLearner): Promise<Proposal> {
  const { title, firstName, lastName } = learner;
  const minor = required(optionalFlag(args, "is_child"), "is_child");
  const classIds = optionalIds(args, "class_ids") ?? [];
  const [{ guardianAccess }, mine] = await Promise.all([listLearners(), listVirtualClasses()]);
  const classes = classIds.map((id) => openClass(mine, id));
  const email = !minor || guardianAccess ? learner.email() : null;
  const name = `${firstName} ${lastName}`;
  return {
    title,
    rows: [
      { label: "Name", after: name },
      { label: "Type", after: minor ? "Child (under 18)" : "Adult" },
      ...(email ? [{ label: minor ? "Guardian's email" : "Email", after: email }] : []),
      {
        label: "Classes",
        after: sentenceList(classes.map((item) => item.name)) || "None yet",
      },
    ],
    notes: [
      email
        ? `${email} will be emailed about this.`
        : "Your plan doesn't include guardian access, so a login id and temporary password will show here once for you to share.",
    ],
    confirmLabel: "Add learner",
    save: async () => {
      const { learner: added, credentials } = await addLearner({
        firstName,
        lastName,
        dateOfBirth: null,
        minor,
        email,
        classIds,
      });
      return {
        message: `${added.firstName} ${added.lastName} was added.`,
        forModel: `learner_id: ${added.id}${credentials ? " Their login shows on the card, for the user only." : ""}`,
        credentials: credentials
          ? {
              learnerName: name,
              loginId: credentials.loginId,
              temporaryPassword: credentials.temporaryPassword,
            }
          : undefined,
      };
    },
  };
}

async function proposeEnrollment(args: Args): Promise<Proposal> {
  const learnerIds = requiredIds(args, "learner_ids");
  const [virtualClass, { learners }] = await Promise.all([classFor(args), listLearners()]);
  const chosen = learnerIds.map((id) => {
    const learner = learners.find((candidate) => candidate.id === id);
    if (!learner) {
      throw new ToolError(`There is no learner with id ${id}. Use find_learner.`);
    }
    return learner;
  });
  const joining = chosen.filter(
    (learner) => !learner.classes.some(({ id }) => id === virtualClass.id),
  );
  if (joining.length === 0) {
    throw new ToolError(`Already enrolled in ${virtualClass.name}.`);
  }
  const names = sentenceList(joining.map(({ firstName, lastName }) => `${firstName} ${lastName}`));
  return {
    title: "Enroll in class",
    rows: [
      { label: "Class", after: virtualClass.name },
      { label: `Learners (${joining.length})`, after: names },
    ],
    notes: ["No email is sent about this."],
    confirmLabel: "Enroll",
    save: async () => {
      await enrollLearners(
        virtualClass.id,
        joining.map(({ id }) => id),
      );
      return {
        message: `${names} ${joining.length === 1 ? "is" : "are"} now in ${virtualClass.name}.`,
      };
    },
  };
}

async function pendingRequest(args: Args): Promise<JoinRequest> {
  const id = requiredId(args, "request_id");
  const requests = await everyPage((page) => listJoinRequests("PENDING", page, PAGE_SIZE));
  const request = requests.find((candidate) => candidate.id === id);
  if (!request) {
    throw new ToolError("There is no pending join request with that id.");
  }
  return request;
}

async function proposeAccept(args: Args): Promise<Proposal> {
  const request = await pendingRequest(args);
  const { firstName, lastName } = splitName(request.name);
  const proposal = await proposeLearner(args, {
    title: "Accept join request",
    firstName: optionalText(args, "first_name", MAX_NAME) ?? firstName,
    lastName: required(
      optionalText(args, "last_name", MAX_NAME) ?? (lastName || undefined),
      "last_name",
    ),
    email: () => request.email,
  });
  return {
    ...proposal,
    rows: [{ label: "Request from", after: request.name }, ...proposal.rows],
    save: async (edited) => {
      const saved = await proposal.save(edited);
      try {
        await markJoinRequestAdded(request.id);
      } catch {
        // The learner exists now, so this must not read as a failure and be tried again.
        return {
          ...saved,
          message: `${saved.message} The request couldn't be marked as added, so it still shows as pending. Don't add them again.`,
        };
      } finally {
        void useJoinRequestsPendingStore.getState().refresh();
      }
      return saved;
    },
  };
}

async function proposeDecline(args: Args): Promise<Proposal> {
  const request = await pendingRequest(args);
  return {
    title: "Dismiss join request",
    rows: [
      { label: "Request from", after: request.name },
      { label: "Email", after: request.email },
    ],
    notes: ["They are not told."],
    confirmLabel: "Dismiss",
    save: async () => {
      await dismissJoinRequest(request.id);
      void useJoinRequestsPendingStore.getState().refresh();
      return { message: `${request.name}'s request was dismissed.` };
    },
  };
}
