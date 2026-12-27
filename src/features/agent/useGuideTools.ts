import { useLocation } from "react-router";
import type { Role } from "@/api/types";
import { agentGuides, agentScreens } from "@/features/agent/guides";
import { guideTools } from "@/features/agent/guideTools";
import { highlightTarget } from "@/features/agent/highlight";
import type { AgentTool } from "@/features/agent/runAgent";
import { useOpenPath, useShowPage } from "@/features/agent/useOpenPath";
import { portalForPath } from "@/features/onboarding/eligibility";
import { useGuides, useStartGuide } from "@/features/onboarding/useGuides";
import { BELOW_LG_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import type { NavItem } from "@/layouts/PortalShell";

/** The Guide tools for this caller, given the menu items they can see. */
export function useGuideTools(navItems: NavItem[], role: Role): AgentTool[] {
  const openPath = useOpenPath();
  const showPage = useShowPage();
  const startGuide = useStartGuide();
  const belowLg = useMediaQuery(BELOW_LG_QUERY);
  const tours = useGuides(portalForPath(useLocation().pathname)).map((entry) => entry.tour);

  return guideTools({
    screens: agentScreens(navItems, role),
    guides: agentGuides(navItems, role, tours, belowLg),
    tours,
    openPath,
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
