import { useEffect, useState } from "react";
import { useBoardSession } from "./boardSession";
import type { BoardTransport } from "./boardTransport";
import { linkedTransports } from "./linkedTransports";
import { Whiteboard } from "./Whiteboard";

/**
 * For trying the board without a call: the tutor's side, and what two students see. Not in
 * production builds - see `routes/index.tsx`.
 */
export function WhiteboardDevPage() {
  const [link] = useState(() => linkedTransports(["LEARNER", "LEARNER"]));
  return (
    <div className="theme-light fixed inset-0 flex flex-col divide-y-4 divide-slate-900 lg:flex-row lg:divide-x-4 lg:divide-y-0">
      <Side label="Tutor" transport={link.tutor} isTutor />
      {link.students.map((transport, index) => (
        <Side key={index} label={`Student ${index + 1}`} transport={transport} />
      ))}
    </div>
  );
}

function Side({
  label,
  transport,
  isTutor = false,
}: {
  label: string;
  transport: BoardTransport;
  isTutor?: boolean;
}) {
  const session = useBoardSession(transport, isTutor);
  useEffect(() => session.open(), [session]);
  return (
    <section aria-label={label} className="min-h-0 min-w-0 flex-1">
      <Whiteboard session={session} />
    </section>
  );
}
