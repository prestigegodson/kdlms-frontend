import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import { uploadMediaFile } from "@/api/files";
import * as liveSessionsApi from "@/api/liveSessions";
import type { JoinView, ParticipantRole } from "@/api/liveSessions";
import type { Role } from "@/api/types";
import { createWhiteboard, type Whiteboard } from "@/api/whiteboards";
import { resetAuthStore, useAuthStore } from "@/stores/authStore";
import { split } from "../whiteboard/boardChunks";
import { encodeMessage } from "../whiteboard/boardProtocol";
import { exportPdf } from "../whiteboard/exportPdf";
import { LiveSessionPage } from "./LiveSessionPage";

const room = vi.hoisted(() => {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  return {
    state: "connected",
    remoteParticipants: new Map<string, unknown>(),
    localParticipant: {
      isScreenShareEnabled: false,
      setScreenShareEnabled: vi.fn(async () => undefined),
      publishData: vi.fn(async () => undefined),
      getTrackPublication: vi.fn<(source: string) => unknown>(),
    },
    on(event: string, listener: (...args: unknown[]) => void) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
      return this;
    },
    off(event: string, listener: (...args: unknown[]) => void) {
      listeners.get(event)?.delete(listener);
      return this;
    },
    emit: (event: string, ...args: unknown[]) =>
      listeners.get(event)?.forEach((listener) => listener(...args)),
  };
});

vi.mock("@livekit/components-styles", () => ({}));
vi.mock("@/api/whiteboards", async () => ({
  ...(await vi.importActual<typeof import("@/api/whiteboards")>("@/api/whiteboards")),
  createWhiteboard: vi.fn(),
  shareWhiteboard: vi.fn(),
  listWhiteboards: vi.fn(),
}));
vi.mock("@/api/files");
vi.mock("../whiteboard/exportPdf");
vi.mock("@livekit/components-react", () => ({
  LiveKitRoom: ({
    children,
    token,
    audio,
    onDisconnected,
  }: {
    children: React.ReactNode;
    token: string;
    audio: unknown;
    onDisconnected: (reason?: number) => void;
  }) => (
    <div data-testid="room" data-token={token} data-audio={String(Boolean(audio))}>
      {/* Stands in for LiveKit closing the room under the participant (DisconnectReason.ROOM_DELETED = 5). */}
      <button type="button" onClick={() => onDisconnected(5)}>
        Simulate room closed
      </button>
      {/* LiveKit's own Leave button (DisconnectReason.CLIENT_INITIATED = 1). */}
      <button type="button" onClick={() => onDisconnected(1)}>
        Simulate leaving
      </button>
      {children}
    </div>
  ),
  VideoConference: () => <p>Video conference</p>,
  // Mirrors the real PreJoin: the join button stays disabled until validation passes, and with no
  // onValidate the default rule demands a non-empty username.
  PreJoin: ({
    joinLabel,
    onSubmit,
    onValidate,
  }: {
    joinLabel: string;
    onSubmit: (values: unknown) => void;
    onValidate?: (values: { username: string }) => boolean;
  }) => {
    const values = {
      videoEnabled: true,
      audioEnabled: true,
      videoDeviceId: "",
      audioDeviceId: "",
      username: "",
    };
    const valid = onValidate ? onValidate(values) : values.username !== "";
    return (
      <button type="button" disabled={!valid} onClick={() => onSubmit(values)}>
        {joinLabel}
      </button>
    );
  },
  useRoomContext: () => room,
}));
vi.mock("@/api/liveSessions", async () => ({
  ...(await vi.importActual<typeof import("@/api/liveSessions")>("@/api/liveSessions")),
  joinLiveSession: vi.fn(),
  endLiveSession: vi.fn(),
}));

function joinView(role: ParticipantRole): JoinView {
  return {
    occurrenceId: "o1",
    classId: "c1",
    className: "Algebra",
    scheduledStart: "2026-10-05T08:00:00Z",
    scheduledEnd: "2026-10-05T09:00:00Z",
    serverUrl: "wss://livekit.test",
    token: "lk-token",
    roomName: "vc-o1",
    role,
    expiresAt: "2026-10-05T09:15:00Z",
    meetingMode: "PLATFORM",
    meetingUrl: null,
    meetingProvider: null,
    signallingUrl: null,
    ticket: null,
    ticketExpiresAt: null,
    iceServers: null,
    peerName: null,
  };
}

function renderAs(role: Role) {
  resetAuthStore();
  useAuthStore.setState({
    user: { id: "user-1", email: "user@example.com", firstName: "A", lastName: "B", role },
    accessToken: "access",
    refreshToken: "refresh",
  });
  const router = createMemoryRouter(
    [
      { path: "/live/:occurrenceId", element: <LiveSessionPage /> },
      { path: "*", element: <p>Portal home</p> },
    ],
    { initialEntries: ["/live/o1"] },
  );
  render(<RouterProvider router={router} />);
}

describe("LiveSessionPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("checks devices, then joins the room with the server's token", async () => {
    vi.mocked(liveSessionsApi.joinLiveSession).mockResolvedValue(joinView("LEARNER"));
    renderAs("LEARNER");

    const join = screen.getByRole("button", { name: "Join session" });
    expect(join).toBeEnabled();
    await userEvent.click(join);

    const room = await screen.findByTestId("room");
    expect(room).toHaveAttribute("data-token", "lk-token");
    expect(room).toHaveAttribute("data-audio", "true");
    expect(screen.getByText("Video conference")).toBeInTheDocument();
    expect(liveSessionsApi.joinLiveSession).toHaveBeenCalledWith("o1");
  });

  it("lets a guardian watch without publishing", async () => {
    vi.mocked(liveSessionsApi.joinLiveSession).mockResolvedValue(joinView("GUARDIAN"));
    renderAs("GUARDIAN");

    expect(screen.queryByRole("button", { name: "Join session" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Watch session" }));

    const room = await screen.findByTestId("room");
    expect(room).toHaveAttribute("data-audio", "false");
    expect(screen.getByText("Watching")).toBeInTheDocument();
  });

  it("lets only the tutor end the session for everyone, after confirming", async () => {
    vi.mocked(liveSessionsApi.joinLiveSession).mockResolvedValue(joinView("CREATOR"));
    vi.mocked(liveSessionsApi.endLiveSession).mockResolvedValue(undefined);
    renderAs("CREATOR");
    await userEvent.click(screen.getByRole("button", { name: "Join session" }));
    await screen.findByTestId("room");

    await userEvent.click(screen.getByRole("button", { name: "End for everyone" }));
    expect(screen.getByText("End session for everyone?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(liveSessionsApi.endLiveSession).not.toHaveBeenCalled();
    expect(screen.queryByText("End session for everyone?")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "End for everyone" }));
    await userEvent.click(screen.getByRole("button", { name: "End session" }));
    expect(liveSessionsApi.endLiveSession).toHaveBeenCalledWith("o1");
    expect(await screen.findByText("Portal home")).toBeInTheDocument();
  });

  it("doesn't offer learners or guardians the end-for-everyone action", async () => {
    vi.mocked(liveSessionsApi.joinLiveSession).mockResolvedValue(joinView("LEARNER"));
    renderAs("LEARNER");
    await userEvent.click(screen.getByRole("button", { name: "Join session" }));
    await screen.findByTestId("room");
    expect(screen.queryByRole("button", { name: "End for everyone" })).not.toBeInTheDocument();
  });

  it("tells a participant the session has ended when the room closes under them", async () => {
    vi.mocked(liveSessionsApi.joinLiveSession).mockResolvedValue(joinView("GUARDIAN"));
    renderAs("GUARDIAN");
    await userEvent.click(screen.getByRole("button", { name: "Watch session" }));
    expect(screen.queryByRole("button", { name: "End for everyone" })).not.toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: "Simulate room closed" }));

    expect(screen.getByRole("heading", { name: "Session ended" })).toBeInTheDocument();
    expect(screen.getByText("The tutor ended the session for everyone.")).toBeInTheDocument();
    expect(screen.getByText("Algebra")).toBeInTheDocument();
    expect(screen.getByText("Watched")).toBeInTheDocument();
    expect(screen.queryByTestId("room")).not.toBeInTheDocument();
  });

  it("shows why the server refused the join", async () => {
    vi.mocked(liveSessionsApi.joinLiveSession).mockRejectedValue(
      new ApiError(422, "This session was cancelled."),
    );
    renderAs("CREATOR");

    await userEvent.click(screen.getByRole("button", { name: "Join session" }));

    expect(await screen.findByText("This session was cancelled.")).toBeInTheDocument();
    expect(screen.queryByTestId("room")).not.toBeInTheDocument();
  });

  it("only reads the session-ending warning from the room's data messages", () => {
    const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
    expect(
      liveSessionsApi.parseSessionEnding(encode({ type: "session-ending", minutesLeft: 5 })),
    ).toEqual({
      type: "session-ending",
      minutesLeft: 5,
    });
    expect(liveSessionsApi.parseSessionEnding(encode({ message: "hi" }))).toBeNull();
    expect(liveSessionsApi.parseSessionEnding(new TextEncoder().encode("not json"))).toBeNull();
  });

  describe("whiteboard", () => {
    const tools = () => screen.queryByRole("toolbar", { name: "Whiteboard tools" });
    const page = () => screen.queryByRole("img", { name: "Whiteboard page" });
    const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

    async function join(role: ParticipantRole) {
      vi.mocked(liveSessionsApi.joinLiveSession).mockResolvedValue(joinView(role));
      renderAs(role);
      await userEvent.click(screen.getByRole("button", { name: /^(Join|Watch) session$/ }));
      await screen.findByTestId("room");
    }

    beforeEach(() => {
      room.localParticipant.isScreenShareEnabled = false;
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    });

    it("opens beside the video conference without replacing it", async () => {
      await join("CREATOR");
      const conference = screen.getByText("Video conference");
      await userEvent.click(screen.getByRole("button", { name: "Open whiteboard" }));
      expect(tools()).toBeInTheDocument();
      expect(screen.getByText("Video conference")).toBe(conference);
      await userEvent.click(screen.getByRole("button", { name: "Close whiteboard" }));
      expect(tools()).not.toBeInTheDocument();
      expect(screen.getByText("Video conference")).toBe(conference);
    });

    describe("saving", () => {
      const click = (name: string) => userEvent.click(screen.getByRole("button", { name }));

      beforeEach(async () => {
        vi.mocked(exportPdf).mockResolvedValue(new Blob(["%PDF-"]));
        vi.mocked(uploadMediaFile).mockResolvedValue({ fileId: "f1" } as never);
        vi.mocked(createWhiteboard).mockResolvedValue({ id: "w1" } as Whiteboard);
        vi.mocked(liveSessionsApi.endLiveSession).mockResolvedValue(undefined);
        await join("CREATOR");
        await click("Open whiteboard");
      });

      it.each(["Simulate room closed", "Simulate leaving"])(
        "keeps an unsaved board to save after the room is gone: %s",
        async (how) => {
          await click("Add blank page");
          await click(how);
          expect(screen.queryByTestId("room")).not.toBeInTheDocument();
          await click("Save");
          expect(await screen.findByText(/Your whiteboard is saved/)).toBeInTheDocument();
          expect(createWhiteboard).toHaveBeenCalledWith("c1", {
            occurrenceId: "o1",
            title: expect.stringContaining("Algebra"),
            files: { pageCount: 2, pdfFileId: "f1", boardFileId: "f1" },
          });
        },
      );

      it("goes straight home when there is nothing to save", async () => {
        await click("Simulate leaving");
        expect(await screen.findByText("Portal home")).toBeInTheDocument();
      });

      it("saves before ending for everyone", async () => {
        await click("Add blank page");
        await click("End for everyone");
        await click("Save and end");
        expect(await screen.findByText("Portal home")).toBeInTheDocument();
        const [saved] = vi.mocked(createWhiteboard).mock.invocationCallOrder;
        const [ended] = vi.mocked(liveSessionsApi.endLiveSession).mock.invocationCallOrder;
        expect(saved).toBeLessThan(ended);
      });
    });

    it("takes turns with the tutor's screen", async () => {
      await join("CREATOR");
      room.localParticipant.isScreenShareEnabled = true;
      await userEvent.click(screen.getByRole("button", { name: "Open whiteboard" }));
      expect(room.localParticipant.setScreenShareEnabled).toHaveBeenCalledWith(false);
      act(() => room.emit("localTrackPublished", { source: "camera" }));
      expect(tools()).toBeInTheDocument();
      act(() => room.emit("localTrackPublished", { source: "screen_share" }));
      expect(tools()).not.toBeInTheDocument();
    });

    it.each(["LEARNER", "GUARDIAN"] as const)("shows a %s only the tutor's board", async (role) => {
      await join(role);
      expect(screen.queryByRole("button", { name: "Open whiteboard" })).not.toBeInTheDocument();
      const pages = [{ id: "p1", background: "blank", aspect: 0.75 }] as const;
      const [piece] = split(
        1,
        encodeMessage({ type: "open", pages: [...pages], currentPageId: "p1" }),
      );
      const from = (as: string) => ({
        identity: as,
        name: as,
        metadata: JSON.stringify({ role: as }),
      });
      act(() => room.emit("dataReceived", piece, from("LEARNER"), 0, "whiteboard"));
      expect(page()).not.toBeInTheDocument();
      act(() => room.emit("dataReceived", piece, from("CREATOR"), 0, "whiteboard"));
      expect(page()).toBeInTheDocument();
    });

    describe("cameras", () => {
      const LOW = 0;
      const HIGH = 2;
      const open = () => userEvent.click(screen.getByRole("button", { name: "Open whiteboard" }));
      const close = () => userEvent.click(screen.getByRole("button", { name: "Close whiteboard" }));

      function publishCamera(isSimulcast: boolean) {
        const videoTrack = {
          isSimulcast,
          setPublishingQuality: vi.fn(),
          mediaStreamTrack: {
            getSettings: () => ({ width: 480, height: 270 }),
            getConstraints: () => ({}),
            applyConstraints: vi.fn(async () => undefined),
          },
        };
        room.localParticipant.getTrackPublication.mockImplementation((source) =>
          source === "camera" ? { videoTrack } : undefined,
        );
        return videoTrack;
      }

      afterEach(() => {
        room.localParticipant.getTrackPublication.mockReset();
      });

      it("sends only the smallest size while the board is open", async () => {
        const track = publishCamera(true);
        await join("CREATOR");
        expect(track.setPublishingQuality).not.toHaveBeenCalled();
        await open();
        expect(track.setPublishingQuality.mock.calls).toEqual([[LOW]]);
        await close();
        expect(track.setPublishingQuality.mock.calls).toEqual([[LOW], [HIGH]]);
      });

      it("does so again whenever the camera may have changed", async () => {
        const track = publishCamera(true);
        await join("CREATOR");
        await open();
        const camera = { source: "camera" };
        const times = () => track.setPublishingQuality.mock.calls.length;
        room.emit("localTrackPublished", camera);
        expect(times()).toBe(2);
        room.emit("trackUnmuted", camera, room.localParticipant);
        expect(times()).toBe(3);
        room.emit("activeDeviceChanged", "videoinput", "other");
        expect(times()).toBe(4);

        room.emit("localTrackPublished", { source: "microphone" });
        room.emit("trackUnmuted", camera, { identity: "someone else" });
        room.emit("activeDeviceChanged", "audioinput", "other");
        expect(times()).toBe(4);
        expect(track.setPublishingQuality).not.toHaveBeenCalledWith(HIGH);
      });

      it("shrinks the picture itself when only one size is sent", async () => {
        const track = publishCamera(false);
        const { applyConstraints } = track.mediaStreamTrack;
        await join("CREATOR");
        await open();
        expect(applyConstraints).toHaveBeenLastCalledWith(
          expect.objectContaining({ width: { ideal: 160 } }),
        );
        await close();
        expect(applyConstraints).toHaveBeenLastCalledWith(
          expect.objectContaining({ width: { ideal: 480 } }),
        );
        expect(track.setPublishingQuality).not.toHaveBeenCalled();
      });
    });

    it("warns that time is short only when the server says so", async () => {
      await join("LEARNER");
      const ending = encode({ type: "session-ending", minutesLeft: 5 });
      act(() => room.emit("dataReceived", ending, { identity: "x" }, 0, undefined));
      expect(screen.queryByText(/ends in about/)).not.toBeInTheDocument();
      act(() => room.emit("dataReceived", ending, undefined, 0, undefined));
      expect(screen.getByText(/ends in about 5 minutes/)).toBeInTheDocument();
    });
  });
});
