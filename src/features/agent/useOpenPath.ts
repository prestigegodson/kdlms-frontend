import { useNavigate } from "react-router";
import { BELOW_LG_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useAgentStore } from "@/stores/agentStore";

/** Lets the old page leave, so a highlight right after can't match one of its elements. */
const PAGE_CHANGE_MS = 300;

/** `keepPanel` leaves the panel up on a phone, for when it has something the user must read. */
export type OpenPath = (path: string, options?: { keepPanel?: boolean }) => Promise<void>;

/** The panel covers the whole screen below `lg`, so it steps aside to show what the Agent did. */
export function useShowPage(): () => void {
  const belowLg = useMediaQuery(BELOW_LG_QUERY);
  return () => {
    if (belowLg) {
      useAgentStore.getState().setOpen(false);
    }
  };
}

export function useOpenPath(): OpenPath {
  const navigate = useNavigate();
  const showPage = useShowPage();
  return async (path, options) => {
    if (!options?.keepPanel) {
      showPage();
    }
    await navigate(path);
    await new Promise((resolve) => window.setTimeout(resolve, PAGE_CHANGE_MS));
  };
}
