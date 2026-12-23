import type { ParticipantRole } from "@/api/liveSessions";

/** Someone else in the call. */
export interface BoardPeer {
  id: string;
  name: string;
  /** From the server, never from the peer itself. Null if unknown. */
  role: ParticipantRole | null;
}

export interface BoardTransportHandlers {
  onConnect: () => void;
  /** Everyone has gone too; no `onPeerLeave` follows. */
  onDisconnect: () => void;
  /** They can receive messages now. Comes again, without a leave, if they reconnect quickly. */
  onPeerJoin: (peer: BoardPeer) => void;
  onPeerLeave: (peerId: string) => void;
  onMessage: (bytes: Uint8Array, from: BoardPeer) => void;
}

/** Carries bytes, whole and in order, to the other boards in the call. */
export interface BoardTransport {
  /** To everyone, or only to the peers in `to`. Resolves when there is room for more. */
  send: (bytes: Uint8Array, to?: string[]) => Promise<void>;
  /** One listener at a time. Reports straight away if already connected, and who is there. */
  listen: (handlers: BoardTransportHandlers) => () => void;
}

/**
 * More than this waiting in the browser would hold a stroke up behind an image: 16 KB is about a
 * quarter of a second on a slow connection.
 */
const MAX_BUFFERED_BYTES = 16 * 1024;

/** A one-on-one call's transport. It outlives the channel, which each new peer connection replaces. */
export class DataChannelTransport implements BoardTransport {
  private channel: RTCDataChannel | null = null;
  private peer: BoardPeer | null = null;
  private connected = false;
  private handlers: BoardTransportHandlers | null = null;
  /** Lets a waiting `send` carry on. */
  private resume: (() => void) | null = null;

  attach(channel: RTCDataChannel, peer: BoardPeer) {
    this.detach();
    this.peer = peer;
    this.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = MAX_BUFFERED_BYTES;
    channel.onopen = () => {
      this.connected = true;
      this.handlers?.onConnect();
      this.handlers?.onPeerJoin(peer);
    };
    channel.onclose = () => this.detach();
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (typeof data !== "string") {
        this.handlers?.onMessage(new Uint8Array(data as ArrayBuffer), peer);
      }
    };
    channel.onbufferedamountlow = () => this.resume?.();
  }

  detach() {
    const { channel, connected } = this;
    if (!channel) return;
    channel.onopen = channel.onclose = channel.onmessage = channel.onbufferedamountlow = null;
    this.channel = null;
    this.connected = false;
    if (connected) this.handlers?.onDisconnect();
    this.resume?.();
  }

  async send(bytes: Uint8Array): Promise<void> {
    const { channel } = this;
    if (!channel || !this.connected) return;
    try {
      channel.send(bytes as Uint8Array<ArrayBuffer>);
    } catch {
      return; // Closing; `onclose` follows.
    }
    if (channel.bufferedAmount <= MAX_BUFFERED_BYTES) return;
    await new Promise<void>((resolve) => {
      this.resume = resolve;
    });
    this.resume = null;
  }

  listen(handlers: BoardTransportHandlers) {
    this.handlers = handlers;
    if (this.connected && this.peer) {
      handlers.onConnect();
      handlers.onPeerJoin(this.peer);
    }
    return () => {
      if (this.handlers === handlers) this.handlers = null;
    };
  }
}
