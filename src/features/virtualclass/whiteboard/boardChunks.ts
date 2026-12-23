/**
 * Cuts messages into pieces small enough for any data channel, so that a stroke can overtake an
 * image that is still being sent. A piece starts with its message's number (4 bytes), its own
 * place in the message (2) and how many pieces there are (2).
 */

export const PIECE_BYTES = 15 * 1024;
export const MAX_MESSAGE_BYTES = 2 * 1024 * 1024;
const HEADER_BYTES = 8;
const BODY_BYTES = PIECE_BYTES - HEADER_BYTES;
const MAX_PIECES = Math.ceil(MAX_MESSAGE_BYTES / BODY_BYTES);
/** A page image can wait half-sent while newer ones overtake it, and a board has 50 pages. */
const MAX_UNFINISHED = 64;

export function split(messageId: number, message: Uint8Array): Uint8Array[] {
  const count = Math.max(1, Math.ceil(message.length / BODY_BYTES));
  return Array.from({ length: count }, (_, index) => {
    const body = message.subarray(index * BODY_BYTES, (index + 1) * BODY_BYTES);
    const piece = new Uint8Array(HEADER_BYTES + body.length);
    const header = new DataView(piece.buffer);
    header.setUint32(0, messageId);
    header.setUint16(4, index);
    header.setUint16(6, count);
    piece.set(body, HEADER_BYTES);
    return piece;
  });
}

/** Puts messages back together. Pieces of one message arrive in order. */
export class BoardReceiver {
  private readonly unfinished = new Map<number, { count: number; bodies: Uint8Array[] }>();

  /** The whole message once its last piece is in, otherwise `null`. */
  receive(piece: Uint8Array): Uint8Array | null {
    if (piece.length < HEADER_BYTES || piece.length > PIECE_BYTES) return null;
    const header = new DataView(piece.buffer, piece.byteOffset);
    const messageId = header.getUint32(0);
    const index = header.getUint16(4);
    const count = header.getUint16(6);
    const message = this.unfinished.get(messageId) ?? { count, bodies: [] };
    const valid =
      count <= MAX_PIECES &&
      index < count &&
      count === message.count &&
      index === message.bodies.length;
    if (!valid) {
      this.unfinished.delete(messageId);
      return null;
    }
    message.bodies.push(piece.subarray(HEADER_BYTES));
    if (message.bodies.length < count) {
      if (this.unfinished.size < MAX_UNFINISHED) this.unfinished.set(messageId, message);
      return null;
    }
    this.unfinished.delete(messageId);
    const whole = new Uint8Array(message.bodies.reduce((total, body) => total + body.length, 0));
    let offset = 0;
    for (const body of message.bodies) {
      whole.set(body, offset);
      offset += body.length;
    }
    return whole;
  }

  clear() {
    this.unfinished.clear();
  }
}

/** `to` is who it is for; everyone when left out. */
type Transmit = (piece: Uint8Array, to?: string[]) => Promise<void>;
type Outgoing = { piece: Uint8Array; to?: string[] };

/** Sends one piece at a time: everything else goes ahead of images, however late it comes. */
export class BoardSender {
  private readonly transmit: Transmit;
  private urgent: Outgoing[] = [];
  private images: Outgoing[] = [];
  private nextId = 0;
  private sending = false;

  /** `transmit` resolves when there is room for the next piece. */
  constructor(transmit: Transmit) {
    this.transmit = transmit;
  }

  send(message: Uint8Array, to?: string[]) {
    this.urgent.push(...this.pieces(message, to));
    void this.run();
  }

  /** The newest image goes first: it is for the page being looked at now. */
  sendImage(message: Uint8Array, to?: string[]) {
    this.images = [...this.pieces(message, to), ...this.images];
    void this.run();
  }

  clear() {
    this.urgent = [];
    this.images = [];
  }

  private pieces(message: Uint8Array, to?: string[]): Outgoing[] {
    return split(this.nextId++, message).map((piece) => ({ piece, to }));
  }

  private async run() {
    if (this.sending) return;
    this.sending = true;
    for (;;) {
      const next = this.urgent.shift() ?? this.images.shift();
      if (!next) break;
      await this.transmit(next.piece, next.to);
    }
    this.sending = false;
  }
}
