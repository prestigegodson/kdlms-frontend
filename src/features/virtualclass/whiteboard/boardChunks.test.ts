import { describe, expect, it } from "vitest";
import { BoardReceiver, BoardSender, MAX_MESSAGE_BYTES, PIECE_BYTES, split } from "./boardChunks";

const message = (length: number, fill = 7) =>
  new Uint8Array(length).map((_, i) => (i + fill) % 251);
const same = (a: Uint8Array | null, b: Uint8Array) =>
  a !== null && a.length === b.length && a.every((byte, index) => byte === b[index]);

function receiveAll(receiver: BoardReceiver, pieces: Uint8Array[]) {
  return pieces.map((piece) => receiver.receive(piece)).filter((whole) => whole !== null);
}

describe("pieces", () => {
  it.each([0, 1, PIECE_BYTES - 8, PIECE_BYTES, 300 * 1024])("rebuilds %i bytes", (length) => {
    const pieces = split(1, message(length));
    expect(pieces.every((piece) => piece.length <= PIECE_BYTES)).toBe(true);
    const [whole, ...others] = receiveAll(new BoardReceiver(), pieces);
    expect(same(whole, message(length))).toBe(true);
    expect(others).toEqual([]);
  });

  it("rebuilds messages whose pieces are mixed together", () => {
    const [a, b] = [message(40_000, 1), message(40_000, 2)];
    const [piecesA, piecesB] = [split(1, a), split(2, b)];
    const mixed = piecesA.flatMap((piece, index) => [piece, piecesB[index]]);
    const whole = receiveAll(new BoardReceiver(), mixed);
    expect(whole).toHaveLength(2);
    expect(same(whole[0], a) && same(whole[1], b)).toBe(true);
  });

  it("drops broken and oversized messages", () => {
    const receiver = new BoardReceiver();
    expect(receiver.receive(new Uint8Array(3))).toBeNull();
    expect(receiver.receive(new Uint8Array(PIECE_BYTES + 1))).toBeNull();
    const pieces = split(1, message(50_000));
    expect(receiveAll(receiver, [pieces[0], ...pieces.slice(2)])).toEqual([]);
    expect(receiveAll(receiver, split(2, message(MAX_MESSAGE_BYTES + PIECE_BYTES)))).toEqual([]);
  });
});

describe("BoardSender", () => {
  /** Lets one piece through at a time. */
  function setup() {
    const sent: number[] = [];
    let release = () => {};
    const sender = new BoardSender((piece) => {
      sent.push(new DataView(piece.buffer).getUint32(0));
      return new Promise((resolve) => (release = resolve));
    });
    const next = async () => {
      release();
      await Promise.resolve();
      await Promise.resolve();
    };
    return { sender, sent, next };
  }

  it("puts strokes ahead of images, and the newest image ahead of older ones", async () => {
    const { sender, sent, next } = setup();
    sender.sendImage(message(PIECE_BYTES * 2)); // 0, in three pieces
    sender.sendImage(message(10)); // 1
    sender.send(message(10)); // 2
    sender.send(message(10)); // 3
    for (let count = 0; count < 6; count++) await next();
    expect(sent).toEqual([0, 2, 3, 1, 0, 0]);
  });

  it("sends nothing more once cleared, until there is something new", async () => {
    const { sender, sent, next } = setup();
    sender.sendImage(message(PIECE_BYTES * 2));
    sender.clear();
    await next();
    expect(sent).toEqual([0]);
    sender.send(message(10));
    expect(sent).toEqual([0, 1]);
  });
});
