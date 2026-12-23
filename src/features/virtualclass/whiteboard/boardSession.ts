import { useEffect, useState, useSyncExternalStore } from "react";
import { BoardReceiver, BoardSender } from "./boardChunks";
import {
  addImagePages,
  type Board,
  type BoardPage,
  createBoard,
  dropItems,
  insertItems,
  type Point,
  type StrokeItem,
} from "./boardModel";
import {
  applyBoardMessage,
  boardChanges,
  decodeMessage,
  encodeMessage,
  type StudentMessage,
  type TutorMessage,
  wholeBoard,
} from "./boardProtocol";
import type { BoardPeer, BoardTransport } from "./boardTransport";
import type { ImportedPage } from "./importPdf";
import { readBytes } from "./readBytes";

export const LIVE_INTERVAL_MS = 50;

/** What someone is in the middle of drawing, or pointing at. */
export type LiveDrawing =
  /** `by` is the student drawing it, on the tutor's board only. */
  { type: "item"; item: StrokeItem; by?: string } | { type: "laser"; at: Point };

/** On a student's board, what they did themselves. The tutor's board has the final say. */
export interface OwnDrawing {
  /** Strokes the tutor hasn't confirmed yet. */
  added: readonly { pageId: string; item: StrokeItem }[];
  /** Items erased, but not yet by the tutor. */
  erased: ReadonlySet<string>;
  /** Everything they drew, so everything they may erase. */
  ids: ReadonlySet<string>;
}

export interface BoardSessionState {
  open: boolean;
  board: Board;
  /** JPEGs of the "image" pages, by page id. A student's arrive as the tutor visits the pages. */
  images: ReadonlyMap<string, Blob>;
  /** Other people's drawings in progress on the current page. */
  live: readonly LiveDrawing[];
  /** On the tutor's board: the learners in the call, and which of them may draw. */
  learners: readonly BoardPeer[];
  allowed: ReadonlySet<string>;
  /** On a student's board: whether the tutor lets them draw. */
  canDraw: boolean;
  own: OwnDrawing;
}

/** On the tutor's side, what is known about each other person for as long as they are connected. */
interface Connection {
  peer: BoardPeer;
  receiver: BoardReceiver;
  /** Pages whose image they have been sent. */
  images: Set<string>;
}

const NOTHING_OWN: OwnDrawing = { added: [], erased: new Set(), ids: new Set() };

/**
 * One call's whiteboard, on either side. The tutor's copy is the real one: every change to it is
 * sent on, and a student's copy only follows. A student who may draw asks the tutor's side to make
 * the change. The tutor sends the whole board to whoever connects, so joining late, refreshing and
 * reconnecting all work the same way, and also for a guardian, who can't send anything.
 */
export class BoardSession {
  readonly isTutor: boolean;
  private readonly transport: BoardTransport;
  private readonly sender: BoardSender;
  private readonly listeners = new Set<() => void>();
  private state: BoardSessionState = {
    open: false,
    board: createBoard(),
    images: new Map(),
    live: [],
    learners: [],
    allowed: new Set(),
    canDraw: false,
    own: NOTHING_OWN,
  };
  private connected = false;
  /** Our own drawing in progress, and how much of it has been sent. */
  private drawing: { pageId: string; live: LiveDrawing; sent: number } | null = null;
  private liveTimer: ReturnType<typeof setTimeout> | null = null;

  /** The tutor's side: everyone connected, and which student drew each item. */
  private readonly connections = new Map<string, Connection>();
  private readonly authors = new Map<string, string>();

  /** A student's side. */
  private readonly fromTutor = new BoardReceiver();
  private tutorId: string | null = null;

  constructor(transport: BoardTransport, isTutor: boolean) {
    this.transport = transport;
    this.isTutor = isTutor;
    this.sender = new BoardSender((piece, to) => transport.send(piece, to));
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): BoardSessionState => this.state;

  /** Starts listening to the others. Returns a function that stops. */
  start(): () => void {
    const stop = this.transport.listen({
      onConnect: () => {
        this.connected = true;
      },
      onDisconnect: () => this.reset(),
      onPeerJoin: (peer) => {
        if (this.isTutor) this.welcome(peer);
      },
      onPeerLeave: (peerId) => {
        if (this.isTutor) this.forget(peerId);
        else if (peerId === this.tutorId) this.loseTutor();
      },
      onMessage: (piece, from) => {
        if (this.isTutor) {
          // Nothing from anyone else is even read.
          const connection = this.connections.get(from.id);
          if (!connection || !this.state.allowed.has(from.id)) return;
          const bytes = connection.receiver.receive(piece);
          const message = bytes && decodeMessage(bytes);
          if (message) this.onStudentMessage(message, from.id);
        } else if (from.role === "CREATOR") {
          this.tutorId = from.id;
          const bytes = this.fromTutor.receive(piece);
          const message = bytes && decodeMessage(bytes);
          if (message) this.follow(message);
        }
      },
    });
    return () => {
      stop();
      this.reset();
    };
  }

  // ---- the tutor's side --------------------------------------------------------------------------

  open() {
    if (!this.isTutor || this.state.open) return;
    this.update({ open: true });
    this.send(wholeBoard(this.state.board));
    void this.sendImage();
  }

  /** Puts the board away. What's on it stays for the next `open`. */
  close() {
    if (!this.isTutor || !this.state.open) return;
    this.endLive();
    this.send([{ type: "close" }]);
    this.update({ open: false, live: [] });
  }

  /** Every change the tutor makes, using the functions in `boardModel.ts`. */
  change(edit: (board: Board) => Board) {
    if (this.isTutor) this.apply(edit(this.state.board));
  }

  addImages(imported: ImportedPage[]) {
    const pages = imported.map((page) => ({ ...page, id: crypto.randomUUID() }));
    const images = new Map(this.state.images);
    pages.forEach(({ id, image }) => images.set(id, image));
    this.update({ images });
    // Also forgets the images of pages that didn't fit.
    this.change((board) => addImagePages(board, pages));
  }

  /** Puts another board in place of this one, for everyone. Its pages may have been here before. */
  replace(board: Board, images: ReadonlyMap<string, Blob>) {
    if (!this.isTutor) return;
    this.endLive();
    this.update({ board, images: keepImages(images, board), live: [] });
    this.connections.forEach((connection) => connection.images.clear());
    if (!this.state.open) return;
    this.send(wholeBoard(board));
    void this.sendImage();
  }

  /** Lets a learner draw, until they are stopped or leave. */
  setAllowed(learnerId: string, on: boolean) {
    const { allowed, learners } = this.state;
    if (allowed.has(learnerId) === on || !learners.some(({ id }) => id === learnerId)) return;
    const next = new Set(allowed);
    if (on) next.add(learnerId);
    else next.delete(learnerId);
    this.update({ allowed: next });
    if (!on) {
      this.endStudentLive(learnerId);
      this.connections.get(learnerId)?.receiver.clear();
    }
    this.send([{ type: "allow-draw", allowed: on }], [learnerId]);
  }

  stopAllDrawing() {
    this.state.allowed.forEach((learnerId) => this.setAllowed(learnerId, false));
  }

  private apply(board: Board) {
    const before = this.state.board;
    if (board === before) return;
    const turned = board.currentPageId !== before.currentPageId;
    if (turned) this.endLive();
    this.update({
      board,
      images: keepImages(this.state.images, board),
      live: turned ? [] : this.state.live,
    });
    if (!this.state.open) return;
    this.send(boardChanges(before, board));
    void this.sendImage();
  }

  /** Someone connected, or did so again: they start with nothing. */
  private welcome(peer: BoardPeer) {
    this.forget(peer.id);
    this.connections.set(peer.id, { peer, receiver: new BoardReceiver(), images: new Set() });
    const { open, board, learners } = this.state;
    this.send(open ? wholeBoard(board) : [{ type: "close" }], [peer.id]);
    if (peer.role === "LEARNER") {
      this.update({ learners: [...learners, peer] });
      this.send([{ type: "allow-draw", allowed: false }], [peer.id]);
    }
    void this.sendImage();
  }

  private forget(peerId: string) {
    if (!this.connections.delete(peerId)) return;
    this.endStudentLive(peerId);
    const allowed = new Set(this.state.allowed);
    allowed.delete(peerId);
    this.update({ allowed, learners: this.state.learners.filter(({ id }) => id !== peerId) });
  }

  /** Sends the current page's image once, to everyone who doesn't have it. */
  private async sendImage() {
    const { board, images, open } = this.state;
    const pageId = board.currentPageId;
    const image = images.get(pageId);
    const missing = Array.from(this.connections.values()).filter((c) => !c.images.has(pageId));
    if (!open || !image || missing.length === 0) return;
    const to =
      missing.length === this.connections.size ? undefined : missing.map(({ peer }) => peer.id);
    missing.forEach((connection) => connection.images.add(pageId));
    try {
      const jpeg = await readBytes(image);
      if (!this.connected) return;
      this.sender.sendImage(encodeMessage({ type: "page-image", pageId, jpeg }), to);
    } catch {
      missing.forEach((connection) => connection.images.delete(pageId));
    }
  }

  /** From a student who may draw. They can add strokes and erase their own, and nothing else. */
  private onStudentMessage(message: TutorMessage, studentId: string) {
    const { board, open, live } = this.state;
    if (!open) return;
    const drawing = live.find((one) => one.type === "item" && one.by === studentId);
    const drawingId = drawing?.type === "item" ? drawing.item.id : null;
    switch (message.type) {
      case "stroke-points": {
        const { pageId, stroke } = message;
        if (pageId !== board.currentPageId || this.isTaken(stroke.id, studentId)) return;
        if (drawingId !== null && drawingId !== stroke.id) this.endStudentLive(studentId);
        this.update({ live: withPoints(this.state.live, stroke, studentId) });
        const others = Array.from(this.connections.keys()).filter((id) => id !== studentId);
        if (others.length > 0) this.send([message], others);
        return;
      }
      case "item-add": {
        const { pageId, entries } = message;
        const page = board.pages.find(({ id }) => id === pageId);
        const item = entries[0]?.item;
        if (!page || entries.length !== 1 || item.type !== "stroke") return;
        if (this.isTaken(item.id, studentId)) return;
        if (drawingId !== null && drawingId !== item.id) this.endStudentLive(studentId);
        this.authors.set(item.id, studentId);
        this.update({ live: withoutStrokes(this.state.live, [item.id]) });
        this.apply(insertItems(board, pageId, [{ index: page.items.length, item }]));
        return;
      }
      case "item-remove": {
        const { pageId, itemIds } = message;
        // They gave up on the stroke they were drawing.
        if (drawingId !== null && itemIds.includes(drawingId)) this.endStudentLive(studentId);
        const page = board.pages.find(({ id }) => id === pageId);
        const theirs = (page?.items ?? [])
          .map(({ id }) => id)
          .filter((id) => itemIds.includes(id) && this.authors.get(id) === studentId);
        if (theirs.length > 0) this.apply(dropItems(board, pageId, theirs));
      }
    }
  }

  /** Whether a student can't use this id: undo and redo can bring back items that are gone now. */
  private isTaken(itemId: string, studentId: string): boolean {
    const { board, live } = this.state;
    const own = this.drawing?.live;
    return (
      this.authors.has(itemId) ||
      (own?.type === "item" && own.item.id === itemId) ||
      live.some((one) => one.type === "item" && one.item.id === itemId && one.by !== studentId) ||
      board.pages.some((page) => page.items.some(({ id }) => id === itemId)) ||
      [...board.undo, ...board.redo].some((step) =>
        step.entries.some(({ item }) => item.id === itemId),
      )
    );
  }

  /** Takes a student's unfinished stroke off every screen. */
  private endStudentLive(studentId: string) {
    const { live, board } = this.state;
    const drawing = live.find((one) => one.type === "item" && one.by === studentId);
    if (drawing?.type !== "item") return;
    const itemIds = [drawing.item.id];
    this.update({ live: withoutStrokes(live, itemIds) });
    this.send([{ type: "item-remove", pageId: board.currentPageId, itemIds }]);
  }

  // ---- both sides --------------------------------------------------------------------------------

  /**
   * Shows the others a stroke as it is drawn, or the tutor's laser. Call it with each movement, and
   * with `null` when the gesture ends, after adding the finished stroke to the board.
   */
  setLive(live: LiveDrawing | null) {
    if (!this.isTutor && !this.state.canDraw) return;
    if (!live) {
      this.endLive();
      return;
    }
    const pageId = this.state.board.currentPageId;
    this.drawing = { pageId, live, sent: this.drawing?.sent ?? 0 };
    this.liveTimer ??= setTimeout(() => this.sendLive(), LIVE_INTERVAL_MS);
  }

  private sendLive() {
    this.liveTimer = null;
    if (!this.drawing || !this.connected || !this.state.open) return;
    const { pageId, live, sent } = this.drawing;
    if (live.type === "laser") {
      this.send([{ type: "laser", pageId, at: live.at }]);
      this.drawing.sent = 1;
      return;
    }
    const points = live.item.points.slice(sent);
    if (points.length === 0) return;
    this.send([{ type: "stroke-points", pageId, stroke: { ...live.item, points } }]);
    this.drawing.sent += points.length;
  }

  private endLive() {
    const { drawing } = this;
    this.dropLive();
    if (!drawing || drawing.sent === 0) return;
    const { pageId, live } = drawing;
    if (live.type === "laser") {
      this.send([{ type: "laser", pageId, at: null }]);
      return;
    }
    const { board, own } = this.state;
    const page = board.pages.find(({ id }) => id === pageId);
    const finished = own.ids.has(live.item.id) || page?.items.some(({ id }) => id === live.item.id);
    // Not finished, so the gesture was abandoned: a second finger landed, for example.
    if (!finished) this.send([{ type: "item-remove", pageId, itemIds: [live.item.id] }]);
  }

  private dropLive() {
    if (this.liveTimer !== null) clearTimeout(this.liveTimer);
    this.liveTimer = null;
    this.drawing = null;
  }

  /** The tutor's go to everyone unless `to` says otherwise; a student's only to the tutor. */
  private send(messages: (TutorMessage | StudentMessage)[], to?: string[]) {
    if (!this.connected || (!this.isTutor && this.tutorId === null)) return;
    const receivers = this.tutorId === null ? to : [this.tutorId];
    messages.forEach((message) => this.sender.send(encodeMessage(message), receivers));
  }

  /** Forgets everything about the last connection, but not the board. */
  private reset() {
    this.connected = false;
    this.sender.clear();
    this.connections.clear();
    if (this.isTutor) {
      if (this.drawing) this.drawing.sent = 0;
      this.update({ live: [], learners: [], allowed: new Set() });
    } else {
      this.loseTutor();
    }
  }

  private update(patch: Partial<BoardSessionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  // ---- a student's side --------------------------------------------------------------------------

  /** Shows the stroke at once, and asks the tutor's side to add it. */
  addOwn(pageId: string, item: StrokeItem) {
    const { canDraw, own } = this.state;
    if (!canDraw) return;
    this.update({
      own: { ...own, added: [...own.added, { pageId, item }], ids: new Set(own.ids).add(item.id) },
    });
    this.send([{ type: "item-add", pageId, entries: [{ index: 0, item }] }]);
  }

  eraseOwn(pageId: string, itemIds: string[]) {
    const { canDraw, own } = this.state;
    const erasing = itemIds.filter((id) => own.ids.has(id));
    if (!canDraw || erasing.length === 0) return;
    this.update({
      own: {
        ...own,
        added: own.added.filter(({ item }) => !erasing.includes(item.id)),
        erased: new Set([...Array.from(own.erased), ...erasing]),
      },
    });
    this.send([{ type: "item-remove", pageId, itemIds: erasing }]);
  }

  private loseTutor() {
    this.tutorId = null;
    this.fromTutor.clear();
    this.stopDrawing();
    this.update({ live: [] });
  }

  /** What the tutor hasn't confirmed by now was refused. */
  private stopDrawing() {
    this.dropLive();
    this.update({ canDraw: false, own: { ...NOTHING_OWN, ids: this.state.own.ids } });
  }

  private follow(message: TutorMessage) {
    const { board: before, images, open } = this.state;
    if (message.type === "allow-draw") {
      if (message.allowed) this.update({ canDraw: true });
      else this.stopDrawing();
      return;
    }
    if (message.type === "page-image") {
      if (!before.pages.some((page) => page.id === message.pageId)) return;
      const image = new Blob([message.jpeg as Uint8Array<ArrayBuffer>], { type: "image/jpeg" });
      this.update({ images: new Map(images).set(message.pageId, image) });
      return;
    }
    // The canvas goes with the board, and whatever was being drawn on it.
    if (message.type === "open" || message.type === "close") this.dropLive();
    const board = applyBoardMessage(before, message);
    // The page went from under the stroke being drawn.
    if (board.currentPageId !== before.currentPageId) this.endLive();
    this.update({
      board,
      images: keepImages(images, board),
      live: this.nextLive(message),
      own: confirmed(this.state.own, message),
      open: message.type === "open" || (open && message.type !== "close"),
    });
  }

  private nextLive(message: TutorMessage): readonly LiveDrawing[] {
    const { live, board } = this.state;
    switch (message.type) {
      case "stroke-points":
        return message.pageId === board.currentPageId ? withPoints(live, message.stroke) : live;
      case "laser": {
        if (message.pageId !== board.currentPageId) return live;
        const strokes = live.filter((one) => one.type === "item");
        return message.at ? [...strokes, { type: "laser", at: message.at }] : strokes;
      }
      case "item-add":
        return withoutStrokes(
          live,
          message.entries.map(({ item }) => item.id),
        );
      case "item-remove":
        return withoutStrokes(live, message.itemIds);
      case "page-add":
        return live;
      default:
        return [];
    }
  }
}

/** Adds the next points to a stroke in progress, or starts it. */
function withPoints(
  live: readonly LiveDrawing[],
  stroke: StrokeItem,
  by?: string,
): readonly LiveDrawing[] {
  const started = live.some((one) => one.type === "item" && one.item.id === stroke.id);
  if (!started) return [...live, { type: "item", item: stroke, by }];
  return live.map((one) =>
    one.type === "item" && one.item.id === stroke.id
      ? { ...one, item: { ...stroke, points: [...one.item.points, ...stroke.points] } }
      : one,
  );
}

/** The same list when there is nothing to drop. */
function withoutStrokes(live: readonly LiveDrawing[], itemIds: string[]): readonly LiveDrawing[] {
  const kept = live.filter((one) => one.type !== "item" || !itemIds.includes(one.item.id));
  return kept.length === live.length ? live : kept;
}

/** What is still to be confirmed after a message from the tutor. The same object if unchanged. */
function confirmed(own: OwnDrawing, message: TutorMessage): OwnDrawing {
  if (own.added.length === 0 && own.erased.size === 0) return own;
  switch (message.type) {
    case "open":
      return { ...NOTHING_OWN, ids: own.ids };
    case "page-delete":
      return { ...own, added: own.added.filter(({ pageId }) => pageId !== message.pageId) };
    case "item-add": {
      const arrived = new Set(message.entries.map(({ item }) => item.id));
      return { ...own, added: own.added.filter(({ item }) => !arrived.has(item.id)) };
    }
    case "item-remove": {
      const erased = Array.from(own.erased).filter((id) => !message.itemIds.includes(id));
      return { ...own, erased: new Set(erased) };
    }
    default:
      return own;
  }
}

/** The page as the student who drew on it should see it now. */
export function withOwnDrawing(page: BoardPage, own: OwnDrawing): BoardPage {
  const added = own.added.filter(({ pageId }) => pageId === page.id).map(({ item }) => item);
  const kept = page.items.filter(({ id }) => !own.erased.has(id));
  if (added.length === 0 && kept.length === page.items.length) return page;
  return { ...page, items: [...kept, ...added] };
}

/** Only the images of pages still on the board. The same map when there is nothing to drop. */
function keepImages(images: ReadonlyMap<string, Blob>, board: Board) {
  const pageIds = new Set(board.pages.map((page) => page.id));
  const kept = Array.from(images).filter(([pageId]) => pageIds.has(pageId));
  return kept.length === images.size ? images : new Map(kept);
}

/** One whiteboard for as long as the component is mounted. `transport` must not change. */
export function useBoardSession(transport: BoardTransport, isTutor: boolean): BoardSession {
  const [session] = useState(() => new BoardSession(transport, isTutor));
  useEffect(() => session.start(), [session]);
  return session;
}

export function useBoardState(session: BoardSession): BoardSessionState {
  return useSyncExternalStore(session.subscribe, session.getState);
}

/** Only this, for a component that shouldn't render again with every stroke. */
export function useBoardOpen(session: BoardSession): boolean {
  return useSyncExternalStore(session.subscribe, () => session.getState().open);
}
