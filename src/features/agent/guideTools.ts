import type { AgentTool } from "@/features/agent/runAgent";
import { type AgentGuide, type AgentScreen, unique } from "@/features/agent/guides";
import type { TourDefinition } from "@/features/onboarding/types";

interface GuideToolsInput {
  screens: AgentScreen[];
  guides: AgentGuide[];
  tours: TourDefinition[];
  openPath: (path: string) => Promise<void>;
  highlight: (target: string) => Promise<boolean>;
  startTour: (tour: TourDefinition) => void;
}

/** What each `data-tour` name is, for the model. One not listed here is offered by name alone. */
const TARGET_NOTES: Record<string, string> = {
  "page-header": "the page's title",
  "page-actions": "the page's main buttons, top right",
  "page-tabs": "the page's tabs",
  "billing-filters": "class, session and term filters",
  "billing-edit-bill": "Edit bill button, shown only after a class is chosen",
  "billing-publish": "Publish bills button, shown only after a term is chosen",
  "billing-copy-prices": "Copy from another session button, shown only after a session is chosen",
  "billing-copy-fares":
    "Copy from another session button for fares, shown only after a session is chosen",
  "billing-preview-quote": "Preview button, shown only after a class and term are chosen",
};

/**
 * The Agent's Guide tools. Every choice is a list built for this caller, and what the model picks is
 * checked against it, so the model can never supply a URL or reach a screen they can't open.
 */
export function guideTools(input: GuideToolsInput): AgentTool[] {
  const { screens, guides, tours, openPath, highlight, startTour } = input;
  const targets = unique(guides.flatMap((guide) => guide.targets));
  const screenName = (path: string | undefined) =>
    screens.find((screen) => screen.path === path)?.name;

  const tools: AgentTool[] = [];
  if (guides.length > 0) {
    tools.push({
      name: "read_guide",
      description:
        "Read a KDLMS how-to guide. Always read the matching guide before explaining how to do something, and use only the steps and button names it gives.",
      parameters: choice(
        "guide",
        guides.map((guide) => guide.id),
        guides.map((guide) => `${guide.id}: ${guide.title}. ${guide.summary}`).join("\n"),
      ),
      run: ({ guide: id }) => {
        const guide = guides.find((candidate) => candidate.id === id);
        if (!guide) {
          return "Error: there is no such guide.";
        }
        return [
          `Guide: ${guide.title}`,
          `Screen: ${screenName(guide.path) ?? "any"}`,
          `Highlight targets: ${guide.targets.join(", ") || "none"}`,
          guide.text,
        ].join("\n");
      },
    });
  }
  if (screens.length > 0) {
    tools.push({
      name: "open_screen",
      description:
        "Take the user to a screen. Use it only when they ask how to do a task there or ask to go there, because they leave their current page.",
      parameters: choice(
        "screen",
        screens.map((screen) => screen.name),
      ),
      run: async ({ screen: name }) => {
        const screen = screens.find((candidate) => candidate.name === name);
        if (!screen) {
          return "Error: there is no such screen for this user.";
        }
        await openPath(screen.path);
        return `Opened ${screen.name}.`;
      },
    });
  }
  if (targets.length > 0) {
    tools.push({
      name: "highlight",
      description:
        "Scroll to and outline a control on the screen that is open now. Open the right screen first.",
      parameters: choice(
        "target",
        targets,
        targets
          .filter((target) => TARGET_NOTES[target])
          .map((target) => `${target}: ${TARGET_NOTES[target]}`)
          .join("\n"),
      ),
      run: async ({ target }) => {
        if (typeof target !== "string" || !targets.includes(target)) {
          return "Error: there is no such target.";
        }
        return (await highlight(target))
          ? "Highlighted."
          : "Not on this screen right now. The user may need to choose something first, such as a class.";
      },
    });
  }
  if (tours.length > 0) {
    tools.push({
      name: "start_walkthrough",
      description:
        "Play a short on-screen tour of a page. Use it only when the user asks to be shown around.",
      parameters: choice(
        "walkthrough",
        tours.map((tour) => tour.key),
        tours.map((tour) => `${tour.key}: ${tour.title}`).join("\n"),
      ),
      run: ({ walkthrough: key }) => {
        const tour = tours.find((candidate) => candidate.key === key);
        if (!tour) {
          return "Error: there is no such walkthrough.";
        }
        startTour(tour);
        return `Started the "${tour.title}" walkthrough.`;
      },
    });
  }
  return tools;
}

/** A JSON schema for one required argument picked from a list. */
function choice(name: string, values: string[], description?: string): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      [name]: { type: "string", enum: values, ...(description ? { description } : {}) },
    },
    required: [name],
    additionalProperties: false,
  };
}
