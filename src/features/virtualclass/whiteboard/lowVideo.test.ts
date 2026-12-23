import { describe, expect, it, vi } from "vitest";
import { limitBitrate, limitCamera, LOW_BITRATE } from "./lowVideo";

function camera(settings: MediaTrackSettings, constraints: MediaTrackConstraints = {}) {
  const applyConstraints = vi.fn<(constraints: MediaTrackConstraints) => Promise<void>>(
    async () => undefined,
  );
  const track = {
    getSettings: () => settings,
    getConstraints: () => constraints,
    applyConstraints,
  } as unknown as MediaStreamTrack;
  return { track, applyConstraints };
}

function sender(encodings: RTCRtpEncodingParameters[]) {
  const setParameters = vi.fn(async (params: { encodings: RTCRtpEncodingParameters[] }) => {
    encodings = params.encodings;
  });
  return {
    sender: {
      getParameters: () => ({ encodings: encodings.map((encoding) => ({ ...encoding })) }),
      setParameters,
    } as unknown as RTCRtpSender,
    setParameters,
    encodings: () => encodings,
  };
}

describe("limitCamera", () => {
  it("shrinks the picture, then puts back the size, frame rate and device it had", async () => {
    const { track, applyConstraints } = camera(
      { width: 640, height: 480, frameRate: 30 },
      { deviceId: { exact: "cam" } },
    );
    await limitCamera(track, true);
    await limitCamera(track, true);
    expect(applyConstraints).toHaveBeenCalledTimes(1);
    expect(applyConstraints).toHaveBeenLastCalledWith({
      deviceId: { exact: "cam" },
      width: { ideal: 160 },
      height: { ideal: 120 },
      frameRate: { ideal: 10 },
    });
    await limitCamera(track, false);
    expect(applyConstraints).toHaveBeenLastCalledWith({
      deviceId: { exact: "cam" },
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30 },
    });
  });

  it("asks for an upright phone's picture the usual way round", async () => {
    const { track, applyConstraints } = camera({ width: 480, height: 640 });
    await limitCamera(track, true);
    await limitCamera(track, false);
    expect(applyConstraints).toHaveBeenLastCalledWith({
      width: { ideal: 640 },
      height: { ideal: 480 },
    });
  });

  it("leaves a camera alone that was never shrunk", async () => {
    const { track, applyConstraints } = camera({});
    await limitCamera(track, false);
    expect(applyConstraints).not.toHaveBeenCalled();
  });

  it("carries on when the browser refuses, and may ask again", async () => {
    const { track, applyConstraints } = camera({ width: 640, height: 480 });
    applyConstraints.mockRejectedValueOnce(new Error("OverconstrainedError"));
    await limitCamera(track, true);
    await limitCamera(track, true);
    expect(applyConstraints).toHaveBeenCalledTimes(2);
  });
});

describe("limitBitrate", () => {
  it.each([[{}], [{ maxBitrate: 450_000 }]])("caps %o, then puts it back", async (normal) => {
    const fake = sender([normal]);
    await limitBitrate(fake.sender, true);
    await limitBitrate(fake.sender, true);
    expect(fake.encodings()).toEqual([{ maxBitrate: LOW_BITRATE }]);
    expect(fake.setParameters).toHaveBeenCalledTimes(1);
    await limitBitrate(fake.sender, false);
    expect(fake.encodings()).toEqual([normal]);
  });

  it("never raises a lower cap", async () => {
    const fake = sender([{ maxBitrate: 90_000 }]);
    await limitBitrate(fake.sender, true);
    await limitBitrate(fake.sender, false);
    expect(fake.setParameters).not.toHaveBeenCalled();
  });

  it("does nothing where the browser can't", async () => {
    await expect(limitBitrate({} as RTCRtpSender, true)).resolves.toBeUndefined();
    const fake = sender([]);
    await limitBitrate(fake.sender, true);
    expect(fake.setParameters).not.toHaveBeenCalled();
  });
});
