import { useLocation, useNavigate } from "react-router";
import type { Role } from "@/api/types";
import { agentGuides, agentScreens } from "@/features/agent/guides";
import { guideTools } from "@/features/agent/guideTools";
import { highlightTarget } from "@/features/agent/highlight";
import type { AgentTool } from "@/features/agent/runAgent";
import { portalForPath } from "@/features/onboarding/eligibility";
import { useGuides, useStartGuide } from "@/features/onboarding/useGuides";
import { BELOW_LG_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import type { NavItem } from "@/layouts/PortalShell";
import { useAgentStore } from "@/stores/agentStore";

/** Lets the old page leave, so a highlight right after can't match one of its elements. */
const PAGE_CHANGE_MS = 300;

/** The Guide tools for this caller, given the menu items they can see. */
export function useGuideTools(navItems: NavItem[], role: Role): AgentTool[] {
  const navigate = useNavigate();
  const startGuide = useStartGuide();
  const belowLg = useMediaQuery(BELOW_LG_QUERY);
  const tours = useGuides(portalForPath(useLocation().pathname)).map((entry) => entry.tour);

  // The panel covers the whole screen below `lg`, so it steps aside to show what the tool did.
  const showPage = () => {
    if (belowLg) {
      useAgentStore.getState().setOpen(false);
    }
  };

  return guideTools({
    screens: agentScreens(navItems, role),
    guides: agentGuides(navItems, role, tours, belowLg),
    tours,
    openPath: async (path) => {
      showPage();
      await navigate(path);
      await new Promise((resolve) => window.setTimeout(resolve, PAGE_CHANGE_MS));
    },
    highlight: (target) => {
      showPage();
      return highlightTarget(target);
    },
    startTour: (tour) => {
      showPage();
      startGuide(tour);
    },
  });
}
