import { useCallback, useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import type { Page } from "@/api/types";

/** A list of saved boards, a page at a time. `load` is captured on first render. */
export function useBoardPages<T>(load: (page: number) => Promise<Page<T>>) {
  const [loader] = useState(() => load);
  const [wanted, setWanted] = useState({ page: 0 });
  const [data, setData] = useState<Page<T> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    loader(wanted.page)
      .then((loaded) => {
        if (!current) return;
        // The last board on the last page was deleted.
        if (loaded.content.length === 0 && loaded.number > 0) {
          setWanted({ page: Math.max(0, loaded.totalPages - 1) });
          return;
        }
        setError(null);
        setData(loaded);
      })
      .catch((err: unknown) => {
        if (current) setError(getErrorMessage(err, "We couldn't load the whiteboards."));
      });
    return () => {
      current = false;
    };
  }, [loader, wanted]);

  const goTo = useCallback((page: number) => setWanted({ page }), []);
  const reload = useCallback(() => {
    setError(null);
    setWanted(({ page }) => ({ page }));
  }, []);
  return { data, error, goTo, reload };
}
