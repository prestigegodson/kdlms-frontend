import { ConnectionState, type Room, RoomEvent } from "livekit-client";
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { BOARD_TOPIC, LiveKitTransport } from "./livekitTransport";

const participant = (identity: string, metadata: string, isActive = true) => ({
  identity,
  name: identity,
  metadata,
  isActive,
});
const learner = participant("ada", '{"role":"LEARNER","learnerIds":[]}');
const ada = { id: "ada", name: "ada", role: "LEARNER" };
const bytes = new Uint8Array([1, 2]);

function setup(...present: ReturnType<typeof participant>[]) {
  const room = Object.assign(new EventEmitter(), {
    state: ConnectionState.Connecting,
    remoteParticipants: new Map(present.map((one) => [one.identity, one])),
    localParticipant: { publishData: vi.fn(async () => undefined) },
  });
  const transport = new LiveKitTransport(room as unknown as Room);
  const handlers = {
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onPeerJoin: vi.fn(),
    onPeerLeave: vi.fn(),
    onMessage: vi.fn(),
  };
  const stop = transport.listen(handlers);
  return { room, transport, handlers, stop };
}
const settled = async (promise: Promise<void>) => {
  let done = false;
  void promise.then(() => (done = true));
  await new Promise((resolve) => setTimeout(resolve));
  return done;
};

describe("LiveKitTransport", () => {
  it("reports who can receive messages, with the role from their token", () => {
    const { room, handlers, stop } = setup(learner, participant("late", "{}", false));
    room.emit(RoomEvent.Connected);
    expect(handlers.onConnect).toHaveBeenCalledTimes(1);
    expect(handlers.onPeerJoin.mock.calls).toEqual([[ada]]);
    room.emit(RoomEvent.ParticipantActive, room.remoteParticipants.get("late"));
    expect(handlers.onPeerJoin).toHaveBeenLastCalledWith({ id: "late", name: "late", role: null });
    room.emit(RoomEvent.ParticipantActive, { identity: "myself" });
    expect(handlers.onPeerJoin).toHaveBeenCalledTimes(2);
    room.emit(RoomEvent.ParticipantDisconnected, learner);
    expect(handlers.onPeerLeave).toHaveBeenCalledWith("ada");
    stop();
    expect(room.eventNames()).toEqual([]);
  });

  it("passes on only the whiteboard's messages from people in the room", () => {
    const { room, handlers } = setup(learner);
    room.emit(RoomEvent.DataReceived, bytes, learner, 0, "chat");
    room.emit(RoomEvent.DataReceived, bytes, undefined, 0, BOARD_TOPIC);
    expect(handlers.onMessage).not.toHaveBeenCalled();
    room.emit(RoomEvent.DataReceived, bytes, learner, 0, BOARD_TOPIC);
    expect(handlers.onMessage.mock.calls).toEqual([[bytes, ada]]);
  });

  it("sends reliably to those asked for, and waits while LiveKit's queue is long", async () => {
    const { room, transport } = setup(learner);
    expect(await settled(transport.send(bytes, ["ada"]))).toBe(true);
    expect(room.localParticipant.publishData).toHaveBeenCalledWith(bytes, {
      reliable: true,
      topic: BOARD_TOPIC,
      destinationIdentities: ["ada"],
    });
    room.emit(RoomEvent.DCBufferStatusChanged, false, 1); // Another channel's.
    expect(await settled(transport.send(bytes))).toBe(true);
    for (const free of [
      () => room.emit(RoomEvent.DCBufferStatusChanged, true, 0),
      () => room.emit(RoomEvent.Reconnected),
      () => room.emit(RoomEvent.Disconnected),
    ]) {
      room.emit(RoomEvent.DCBufferStatusChanged, false, 0);
      const sending = transport.send(bytes);
      expect(await settled(sending)).toBe(false);
      free();
      expect(await settled(sending)).toBe(true);
    }
  });

  it("carries on when a message can't be sent", async () => {
    const { room, transport } = setup();
    room.localParticipant.publishData.mockRejectedValueOnce(new Error("closed"));
    expect(await settled(transport.send(bytes))).toBe(true);
  });
});
