import type { ParticipantRole } from "@/api/liveSessions";
import type { BoardPeer, BoardTransport, BoardTransportHandlers } from "./boardTransport";

interface End {
  peer: BoardPeer;
  online: boolean;
  handlers: BoardTransportHandlers | null;
}

/** A tutor's transport and others' joined in memory, for tests and the development page. */
export function linkedTransports(roles: ParticipantRole[] = ["LEARNER"]) {
  const tutor: End = {
    peer: { id: "tutor", name: "Tutor", role: "CREATOR" },
    online: true,
    handlers: null,
  };
  const students = roles.map((role, index): End => {
    const name = `Student ${index + 1}`;
    return { peer: { id: `student-${index + 1}`, name, role }, online: true, handlers: null };
  });
  const ends = [tutor, ...students];
  const others = (end: End) =>
    ends.filter((other) => other !== end && other.online && other.handlers !== null);

  const arrive = (end: End) => {
    if (!end.online || !end.handlers) return;
    end.handlers.onConnect();
    for (const other of others(end)) {
      other.handlers?.onPeerJoin(end.peer);
      end.handlers.onPeerJoin(other.peer);
    }
  };
  const depart = (end: End) => others(end).forEach((o) => o.handlers?.onPeerLeave(end.peer.id));

  const transport = (end: End): BoardTransport => ({
    send: async (bytes, to) => {
      await Promise.resolve();
      if (!end.online) return;
      for (const other of others(end)) {
        if (!to || to.includes(other.peer.id)) other.handlers?.onMessage(bytes, end.peer);
      }
    },
    listen: (handlers) => {
      end.handlers = handlers;
      arrive(end);
      return () => {
        if (end.handlers !== handlers) return;
        end.handlers = null;
        if (end.online) depart(end);
      };
    },
  });

  return {
    tutor: transport(tutor),
    students: students.map(transport),
    /** By place in `students`. */
    connect: (index: number) => {
      students[index].online = true;
      arrive(students[index]);
    },
    disconnect: (index: number) => {
      students[index].online = false;
      students[index].handlers?.onDisconnect();
      depart(students[index]);
    },
  };
}
