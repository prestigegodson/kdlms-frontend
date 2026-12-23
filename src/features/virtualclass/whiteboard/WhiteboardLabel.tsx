import type { MyWhiteboard } from "@/api/whiteboards";
import { dateInZone, longDate } from "../scheduleUtils";

/** A saved board's name, date and length, in a list. */
export function WhiteboardLabel({ board }: { board: MyWhiteboard }) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return (
    <div className="min-w-0 flex-1">
      <p className="break-words text-sm font-medium text-slate-900">{board.title}</p>
      <p className="text-sm text-slate-500">
        {longDate(dateInZone(board.createdAt, zone))} · {board.pageCount}{" "}
        {board.pageCount === 1 ? "page" : "pages"}
      </p>
    </div>
  );
}
