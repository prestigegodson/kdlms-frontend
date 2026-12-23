import { describe, expect, it, vi } from "vitest";
import { FakeDataChannel } from "../direct/testFakes";
import { DataChannelTransport } from "./boardTransport";

const peer = { id: "p", name: "Ada", role: "LEARNER" } as const;

function setup() {
  const transport = new DataChannelTransport();
  const channel = new FakeDataChannel();
  const handlers = {
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onPeerJoin: vi.fn(),
    onPeerLeave: vi.fn(),
    onMessage: vi.fn(),
  };
  transport.listen(handlers);
  transport.attach(channel as unknown as RTCDataChannel, peer);
  return { transport, channel, handlers };
}

const bytes = new Uint8Array([1, 2]);
const settled = async (promise: Promise<void>) => {
  let done = false;
  void promise.then(() => (done = true));
  await new Promise((resolve) => setTimeout(resolve));
  return done;
};

describe("DataChannelTransport", () => {
  it("carries bytes once the channel opens", async () => {
    const { transport, channel, handlers } = setup();
    expect(channel.binaryType).toBe("arraybuffer");
    await transport.send(bytes);
    expect(channel.send).not.toHaveBeenCalled();
    channel.onopen?.();
    expect(handlers.onConnect).toHaveBeenCalledTimes(1);
    await transport.send(bytes);
    expect(channel.send).toHaveBeenCalledWith(bytes);
    channel.onmessage?.({ data: bytes.buffer });
    channel.onmessage?.({ data: "text" });
    expect(handlers.onMessage.mock.calls).toEqual([[bytes, peer]]);
    expect(handlers.onPeerJoin.mock.calls).toEqual([[peer]]);
  });

  it("waits while the channel is full", async () => {
    const { transport, channel } = setup();
    channel.onopen?.();
    channel.bufferedAmount = 20_000;
    const sending = transport.send(bytes);
    expect(await settled(sending)).toBe(false);
    channel.onbufferedamountlow?.();
    expect(await settled(sending)).toBe(true);
  });

  it("stops waiting when the channel closes, and tells the listener", async () => {
    const { transport, channel, handlers } = setup();
    channel.onopen?.();
    channel.bufferedAmount = 20_000;
    const sending = transport.send(bytes);
    channel.onclose?.();
    expect(await settled(sending)).toBe(true);
    expect(handlers.onDisconnect).toHaveBeenCalledTimes(1);
  });
});
