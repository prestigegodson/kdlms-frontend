import { ConnectionState, type RemoteParticipant, type Room, RoomEvent } from "livekit-client";
import type { ParticipantRole } from "@/api/liveSessions";
import type { BoardPeer, BoardTransport, BoardTransportHandlers } from "./boardTransport";

export const BOARD_TOPIC = "whiteboard";
/** `DataChannelKind.RELIABLE`, which LiveKit exports only as a type. */
const RELIABLE = 0;

/** A LiveKit room's transport. The server passes each message on, so a tutor sends it only once. */
export class LiveKitTransport implements BoardTransport {
  private readonly room: Room;
  /** Whether LiveKit's own queue is short enough to add to. */
  private low = true;
  /** Lets a waiting `send` carry on. */
  private resume: (() => void) | null = null;

  constructor(room: Room) {
    this.room = room;
  }

  async send(bytes: Uint8Array, to?: string[]): Promise<void> {
    try {
      await this.room.localParticipant.publishData(bytes as Uint8Array<ArrayBuffer>, {
        reliable: true,
        topic: BOARD_TOPIC,
        destinationIdentities: to,
      });
    } catch {
      return; // The room has closed.
    }
    // LiveKit would queue a whole image, and hold every stroke up behind it.
    if (this.low) return;
    await new Promise<void>((resolve) => {
      this.resume = resolve;
    });
    this.resume = null;
  }

  listen(handlers: BoardTransportHandlers) {
    const { room } = this;
    const connect = () => {
      handlers.onConnect();
      room.remoteParticipants.forEach((participant) => {
        if (participant.isActive) handlers.onPeerJoin(toPeer(participant));
      });
    };
    const setLow = (low: boolean) => {
      this.low = low;
      if (low) this.resume?.();
    };
    const onBuffer = (low: boolean, kind: number) => {
      if (kind === RELIABLE) setLow(low);
    };
    const onLow = () => setLow(true);
    const onDisconnected = () => {
      setLow(true);
      handlers.onDisconnect();
    };
    const onActive = (participant: { identity: string }) => {
      const remote = room.remoteParticipants.get(participant.identity);
      if (remote) handlers.onPeerJoin(toPeer(remote));
    };
    const onLeave = (participant: RemoteParticipant) => handlers.onPeerLeave(participant.identity);
    const onData = (
      bytes: Uint8Array,
      participant?: RemoteParticipant,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic === BOARD_TOPIC && participant) handlers.onMessage(bytes, toPeer(participant));
    };

    room
      .on(RoomEvent.Connected, connect)
      .on(RoomEvent.Disconnected, onDisconnected)
      // The queue starts again with the new connection.
      .on(RoomEvent.Reconnected, onLow)
      .on(RoomEvent.ParticipantActive, onActive)
      .on(RoomEvent.ParticipantDisconnected, onLeave)
      .on(RoomEvent.DataReceived, onData)
      .on(RoomEvent.DCBufferStatusChanged, onBuffer);
    if (room.state === ConnectionState.Connected) connect();
    return () => {
      room
        .off(RoomEvent.Connected, connect)
        .off(RoomEvent.Disconnected, onDisconnected)
        .off(RoomEvent.Reconnected, onLow)
        .off(RoomEvent.ParticipantActive, onActive)
        .off(RoomEvent.ParticipantDisconnected, onLeave)
        .off(RoomEvent.DataReceived, onData)
        .off(RoomEvent.DCBufferStatusChanged, onBuffer);
      onLow();
    };
  }
}

function toPeer(participant: RemoteParticipant): BoardPeer {
  const { identity, name, metadata } = participant;
  return { id: identity, name: name || "Participant", role: roleOf(metadata) };
}

/** The server signs the metadata into the join token, and nobody may change their own. */
function roleOf(metadata: string | undefined): ParticipantRole | null {
  try {
    const { role } = JSON.parse(metadata ?? "") as { role?: unknown };
    return role === "CREATOR" || role === "LEARNER" || role === "GUARDIAN" ? role : null;
  } catch {
    return null;
  }
}
