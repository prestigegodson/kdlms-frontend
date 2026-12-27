import type { Role } from "@/api/types";
import { billingTabs } from "@/features/billing/billingTabs";
import { billingAccess, billingTopics } from "@/features/billing/billingTopics";
import { nodeToText } from "@/features/agent/nodeToText";
import { TUTOR_GUIDES } from "@/features/agent/tutorGuides";
import { stepsFor } from "@/features/onboarding/eligibility";
import type { TourDefinition } from "@/features/onboarding/types";

const BILLING_HREF = "/school/billing";

/** A screen the Agent can open. The model only ever sees and picks its name. */
export interface AgentScreen {
  name: string;
  path: string;
}

/** A how-to guide the Agent can read. */
export interface AgentGuide {
  id: string;
  title: string;
  summary: string;
  /** Where it applies - absent for a guide to the whole portal. */
  path?: string;
  targets: string[];
  text: string;
}

interface NavLink {
  label: string;
  href: string;
}

/** Every screen in the caller's own menu, plus each Fees & Bills tab they can open. */
export function agentScreens(navItems: NavLink[], role: Role): AgentScreen[] {
  return navItems.flatMap(({ label, href }) => [
    { name: label, path: href },
    ...(href === BILLING_HREF
      ? billingTabs(role, true).map((tab) => ({
          name: `${label}: ${tab.label}`,
          path: `${href}?tab=${tab.value}`,
        }))
      : []),
  ]);
}

/**
 * Every guide the caller can use. `tours` must already be filtered for them (useGuides). The rest
 * follow the visible nav items, so a page they can't open never has a guide here.
 */
export function agentGuides(
  navItems: NavLink[],
  role: Role,
  tours: TourDefinition[],
  mobile: boolean,
): AgentGuide[] {
  const visible = new Set(navItems.map((item) => item.href));
  const billing = visible.has(BILLING_HREF) ? billingTopics(billingAccess(role, true)) : [];
  return [
    ...tours.map((tour) => {
      const steps = stepsFor(tour, role, mobile).map((step) => ({
        target: (mobile && step.mobileTarget) || step.target,
        text: `- ${step.title}: ${step.body}`,
      }));
      return {
        id: tour.key,
        title: tour.title,
        summary: tour.description,
        path: tour.route,
        targets: unique(steps.flatMap((step) => step.target ?? [])),
        text: steps.map((step) => step.text).join("\n"),
      };
    }),
    ...billing.map((topic) => ({
      id: `billing.${topic.id}`,
      title: topic.title,
      summary: topic.summary,
      path: `${BILLING_HREF}?tab=${topic.tab}`,
      targets: topic.targets ?? [],
      text: nodeToText(topic.body),
    })),
    ...TUTOR_GUIDES.filter((guide) => visible.has(guide.href)).map((guide) => ({
      id: guide.id,
      title: guide.title,
      summary: guide.summary,
      path: guide.href,
      targets: guide.targets,
      text: guide.steps.map((step, index) => `${index + 1}. ${step}`).join("\n"),
    })),
  ];
}

export function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}
