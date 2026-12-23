import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadMediaFile } from "@/api/files";
import type { JoinView } from "@/api/liveSessions";
import { createWhiteboard, type Whiteboard } from "@/api/whiteboards";
import { split } from "../whiteboard/boardChunks";
import { type TutorMessage, encodeMessage } from "../whiteboard/boardProtocol";
import { exportPdf } from "../whiteboard/exportPdf";
import { LOW_BITRATE } from "../whiteboard/lowVideo";
import type { CallDeps } from "./callController";
import { DirectCallPage } from "./DirectCallPage";
import {
  directSession,
  type FakeDataChannel,
  FakePeerConnection,
  FakeSocket,
  fakeStream,
  fakeTrack,
} from "./testFakes";
import { useDirectCall } from "./useDirectCall";

vi.mock("webrtc-adapter", () => ({}));
vi.mock("@/api/whiteboards", async () => ({
  ...(await vi.importActual<typeof import("@/api/whiteboards")>("@/api/whiteboards")),
  createWhiteboard: vi.fn(),
  shareWhiteboard: vi.fn(),
  listWhiteboards: vi.fn(),
}));
vi.mock("@/api/files");
vi.mock("../whiteboard/exportPdf");

function mediaError(name: string) {
  return Object.assign(new Error(name), { name });
}

function stubMediaDevices(
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
) {
  const devices = {
    getUserMedia: vi.fn(getUserMedia),
    enumerateDevices: vi.fn(async () => [] as MediaDeviceInfo[]),
  };
  Object.defineProperty(navigator, "mediaDevices", { value: devices, configurable: true });
  return devices;
}

function renderPage(session: JoinView) {
  const router = createMemoryRouter(
    [
      {
        path: "/live/:occurrenceId",
        element: <DirectCallPage session={session} home="/learner" />,
      },
    ],
    { initialEntries: ["/live/o1"] },
  );
  render(<RouterProvider router={router} />);
}

describe("DirectCallPage", () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, "mediaDevices");
  });

  it("asks an in-app browser to open the link in Safari or Chrome", async () => {
    Reflect.deleteProperty(navigator, "mediaDevices");
    renderPage(directSession({ role: "LEARNER" }));

    expect(await screen.findByText("Open this link in Safari or Chrome")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy link/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Join call/ })).not.toBeInTheDocument();
  });

  it("explains how to unblock a denied camera and microphone", async () => {
    stubMediaDevices(async () => {
      throw mediaError("NotAllowedError");
    });
    renderPage(directSession({ role: "LEARNER" }));

    expect(await screen.findByText("Camera and microphone are blocked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("joins with the microphone alone when there's no camera", async () => {
    const devices = stubMediaDevices(async (constraints) => {
      if (constraints.video) throw mediaError("NotFoundError");
      return fakeStream([fakeTrack("audio")]);
    });
    renderPage(directSession({ role: "LEARNER" }));

    expect(await screen.findByText("No camera found")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join call/ })).toBeEnabled();
    expect(devices.getUserMedia).toHaveBeenLastCalledWith({ audio: true });
  });

  it("offers a listen-only join when there's no camera or microphone", async () => {
    stubMediaDevices(async () => {
      throw mediaError("NotFoundError");
    });
    renderPage(directSession({ role: "LEARNER" }));

    expect(await screen.findByText("No camera or microphone found")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join to listen only/ })).toBeEnabled();
  });

  it("lets a guardian watch without a device check", async () => {
    const devices = stubMediaDevices(async () => fakeStream([]));
    renderPage(directSession({ role: "GUARDIAN" }));

    expect(await screen.findByRole("button", { name: /Watch lesson/ })).toBeInTheDocument();
    expect(devices.getUserMedia).not.toHaveBeenCalled();
  });

  it("shows the waiting screen once joined", async () => {
    stubMediaDevices(async () => fakeStream([fakeTrack("audio")]));
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
    try {
      renderPage(directSession({ role: "LEARNER", peerName: "Mr Okafor" }));
      await userEvent.click(await screen.findByRole("button", { name: /Join call/ }));
      const socket = await vi.waitFor(() => {
        expect(FakeSocket.instances.length).toBeGreaterThan(0);
        return FakeSocket.latest();
      });
      socket.open();
      socket.receive({ type: "welcome", role: "LEARNER", peerPresent: false, expiresAt: "x" });

      expect(await screen.findByText("Waiting for Mr Okafor to join…")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Leave" })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
      FakeSocket.instances = [];
    }
  });

  describe("screen share", () => {
    /** Joins the call as `role`; `display` adds `getDisplayMedia` to the stubbed devices. */
    async function joinCall(role: JoinView["role"], display: boolean) {
      const devices = stubMediaDevices(async () =>
        fakeStream([fakeTrack("audio"), fakeTrack("video")]),
      );
      if (display) {
        Object.assign(devices, {
          getDisplayMedia: vi.fn(async () => fakeStream([fakeTrack("video")])),
        });
      }
      vi.stubGlobal("WebSocket", FakeSocket);
      vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
      renderPage(directSession({ role }));
      await userEvent.click(await screen.findByRole("button", { name: /Join call/ }));
      return devices as typeof devices & { getDisplayMedia?: ReturnType<typeof vi.fn> };
    }

    afterEach(() => {
      vi.unstubAllGlobals();
      FakeSocket.instances = [];
    });

    it("lets the tutor share their screen, switching the camera off", async () => {
      const devices = await joinCall("CREATOR", true);
      await userEvent.click(await screen.findByRole("button", { name: "Share your screen" }));

      expect(devices.getDisplayMedia).toHaveBeenCalled();
      expect(
        await screen.findByRole("button", { name: "Stop sharing your screen" }),
      ).toBeInTheDocument();
      expect(screen.getByText("You're sharing your screen")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Camera is off while you share your screen" }),
      ).toBeDisabled();
    });

    it("shows the tutor's shared screen full-size, with the learner moved to the small box", async () => {
      await joinCall("CREATOR", true);
      expect(await screen.findByLabelText("Your video")).toBeInTheDocument();
      expect(screen.getByTestId("peer-view")).toHaveClass("inset-0");

      await userEvent.click(await screen.findByRole("button", { name: "Share your screen" }));

      const shared = await screen.findByLabelText("Your shared screen");
      expect(shared).toHaveClass("h-full", "w-full", "object-contain");
      expect(shared.parentElement).toBe(screen.getByRole("main"));
      expect(screen.getByTestId("peer-view")).toHaveClass("bottom-3", "right-3");
      expect(screen.queryByLabelText("Your video")).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Stop sharing your screen" }));

      expect(await screen.findByLabelText("Your video")).toBeInTheDocument();
      expect(screen.queryByLabelText("Your shared screen")).not.toBeInTheDocument();
      expect(screen.getByTestId("peer-view")).toHaveClass("inset-0");
    });

    it("has no share button where the browser can't share a screen", async () => {
      await joinCall("CREATOR", false);
      expect(await screen.findByRole("button", { name: "Turn camera off" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Share your screen" })).not.toBeInTheDocument();
    });

    it("has no share button for a learner", async () => {
      await joinCall("LEARNER", true);
      expect(await screen.findByRole("button", { name: "Turn camera off" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Share your screen" })).not.toBeInTheDocument();
    });
  });

  describe("whiteboard", () => {
    async function joinCall(
      role: JoinView["role"],
      pickScreen?: () => Promise<MediaStream>,
      peerRole = role === "CREATOR" ? "LEARNER" : "CREATOR",
    ) {
      const devices = stubMediaDevices(async () =>
        fakeStream([fakeTrack("audio"), fakeTrack("video")]),
      );
      if (pickScreen) Object.assign(devices, { getDisplayMedia: pickScreen });
      vi.stubGlobal("WebSocket", FakeSocket);
      vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
      renderPage(directSession({ role }));
      await userEvent.click(
        await screen.findByRole("button", { name: role === "GUARDIAN" ? /Watch/ : /Join call/ }),
      );
      await vi.waitFor(() => expect(FakeSocket.instances.length).toBeGreaterThan(0));
      const socket = FakeSocket.latest();
      act(() => {
        socket.open();
        socket.receive({ type: "welcome", role, peerPresent: true, peerRole, expiresAt: "x" });
      });
      const pc = FakePeerConnection.latest();
      act(() => {
        pc.ontrack?.({ streams: [fakeStream([fakeTrack("video")])] });
        pc.channel.onopen?.();
      });
      return pc.channel;
    }

    /** The other side says `message`. */
    const receive = (channel: FakeDataChannel, message: TutorMessage) =>
      act(() => {
        for (const piece of split(1, encodeMessage(message))) {
          channel.onmessage?.({ data: piece.buffer });
        }
      });

    const open = () => userEvent.click(screen.getByRole("button", { name: "Open whiteboard" }));
    const tools = () => screen.queryByRole("toolbar", { name: "Whiteboard tools" });

    beforeEach(() => {
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      FakeSocket.instances = [];
      FakePeerConnection.instances = [];
    });

    it("opens beside the videos without replacing the learner's, so the sound carries on", async () => {
      await joinCall("CREATOR");
      const video = screen.getByLabelText("Ada Lovelace's video");
      await open();
      expect(tools()).toBeInTheDocument();
      expect(screen.getByLabelText("Ada Lovelace's video")).toBe(video);
      expect(screen.getByTestId("peer-view")).not.toHaveClass("inset-0");
      expect(screen.getByLabelText("Your video")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Close whiteboard" }));
      expect(tools()).not.toBeInTheDocument();
      expect(screen.getByLabelText("Ada Lovelace's video")).toBe(video);
      expect(screen.getByTestId("peer-view")).toHaveClass("inset-0");
    });

    const cameraEncodings = () =>
      FakePeerConnection.latest().senders.find((sender) => sender.track?.kind === "video")
        ?.encodings;

    it("sends the tutor's camera as a thumbnail while it's open", async () => {
      await joinCall("CREATOR");
      expect(cameraEncodings()).toEqual([{}]);
      await open();
      expect(cameraEncodings()).toEqual([{ maxBitrate: LOW_BITRATE }]);
      await userEvent.click(screen.getByRole("button", { name: "Close whiteboard" }));
      expect(cameraEncodings()).toEqual([{}]);
    });

    it("sends the learner's camera as a thumbnail when the tutor opens it", async () => {
      const channel = await joinCall("LEARNER");
      const page = { id: "p1", background: "blank", aspect: 0.75 } as const;
      receive(channel, { type: "open", pages: [page], currentPageId: "p1" });
      await vi.waitFor(() => expect(cameraEncodings()).toEqual([{ maxBitrate: LOW_BITRATE }]));
      receive(channel, { type: "close" });
      await vi.waitFor(() => expect(cameraEncodings()).toEqual([{}]));
    });

    it("takes turns with screen sharing", async () => {
      await joinCall("CREATOR", async () => fakeStream([fakeTrack("video")]));
      await open();
      await userEvent.click(screen.getByRole("button", { name: "Share your screen" }));
      expect(await screen.findByLabelText("Your shared screen")).toBeInTheDocument();
      expect(tools()).not.toBeInTheDocument();

      await open();
      expect(tools()).toBeInTheDocument();
      expect(screen.queryByLabelText("Your shared screen")).not.toBeInTheDocument();
    });

    it("stays open when the screen picker is cancelled", async () => {
      await joinCall("CREATOR", async () => {
        throw mediaError("NotAllowedError");
      });
      await open();
      await userEvent.click(screen.getByRole("button", { name: "Share your screen" }));
      expect(tools()).toBeInTheDocument();
    });

    describe("saving", () => {
      const click = (name: string) => userEvent.click(screen.getByRole("button", { name }));

      beforeEach(() => {
        vi.mocked(exportPdf).mockResolvedValue(new Blob(["%PDF-"]));
        vi.mocked(uploadMediaFile).mockResolvedValue({ fileId: "f1" } as never);
        vi.mocked(createWhiteboard).mockReset();
        vi.mocked(createWhiteboard).mockResolvedValue({ id: "w1" } as Whiteboard);
      });

      it("offers to save changes before ending, and stays in the lesson if that fails", async () => {
        await joinCall("CREATOR");
        await open();
        await click("Add blank page");
        await click("End lesson");
        vi.mocked(createWhiteboard).mockRejectedValueOnce(new Error("offline"));
        await click("Save and end");
        expect(await screen.findByText(/couldn't be saved/)).toBeInTheDocument();
        expect(screen.queryByText("Class details")).not.toBeInTheDocument();

        await click("Save and end");
        expect(await screen.findByText("Class details")).toBeInTheDocument();
        expect(screen.queryByRole("region", { name: "Your whiteboard" })).not.toBeInTheDocument();
        expect(vi.mocked(createWhiteboard).mock.lastCall?.[1].files.pageCount).toBe(2);
      });

      it("still offers to save once the lesson is over", async () => {
        await joinCall("CREATOR");
        await open();
        await click("Add blank page");
        await click("End lesson");
        await click("End without saving");
        expect(await screen.findByText("Class details")).toBeInTheDocument();
        await click("Save");
        expect(await screen.findByText(/Your whiteboard is saved/)).toBeInTheDocument();
      });

      it("ends without a question when there is nothing to save", async () => {
        await joinCall("CREATOR");
        await click("End lesson");
        expect(screen.queryByRole("button", { name: "Save and end" })).not.toBeInTheDocument();
      });
    });

    it("lets a learner draw once the tutor allows it", async () => {
      const channel = await joinCall("LEARNER");
      const page = { id: "p1", background: "blank", aspect: 0.75 } as const;
      receive(channel, { type: "open", pages: [page], currentPageId: "p1" });
      receive(channel, { type: "allow-draw", allowed: true });
      expect(tools()).toBeInTheDocument();
      receive(channel, { type: "allow-draw", allowed: false });
      expect(tools()).not.toBeInTheDocument();
    });

    it.each([
      ["LEARNER", 1],
      ["GUARDIAN", 0],
    ])("offers the tutor drawing for a %s who was there first: %i", async (peerRole, count) => {
      await joinCall("CREATOR", undefined, peerRole);
      await open();
      await userEvent.click(screen.getByRole("button", { name: "Who can draw" }));
      expect(screen.queryAllByRole("switch", { name: "Ada Lovelace" })).toHaveLength(count);
    });

    it.each(["LEARNER", "GUARDIAN"] as const)(
      "shows a %s the tutor's board, to watch",
      async (role) => {
        const channel = await joinCall(role);
        expect(screen.queryByRole("button", { name: "Open whiteboard" })).not.toBeInTheDocument();
        const page = { id: "p1", background: "blank", aspect: 0.75 } as const;
        receive(channel, { type: "open", pages: [page], currentPageId: "p1" });
        expect(screen.getByRole("img", { name: "Whiteboard page" })).toBeInTheDocument();
        expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
        expect(tools()).not.toBeInTheDocument();
        receive(channel, { type: "close" });
        expect(screen.queryByRole("img", { name: "Whiteboard page" })).not.toBeInTheDocument();
      },
    );
  });
});

describe("useDirectCall", () => {
  it("opens one socket under StrictMode's double mount, spending the ticket once", async () => {
    FakeSocket.instances = [];
    const deps: Partial<CallDeps> = {
      WebSocket: FakeSocket as unknown as CallDeps["WebSocket"],
      RTCPeerConnection: FakePeerConnection as unknown as typeof RTCPeerConnection,
      events: null,
    };
    const { result, unmount } = renderHook(() => useDirectCall(directSession(), null, deps), {
      wrapper: StrictMode,
    });
    await vi.waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    expect(result.current.state.phase).toBe("connecting");
    unmount();
    expect(FakeSocket.latest().closedWith).toBe(1000);
  });
});
