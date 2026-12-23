/** While the whiteboard is open, cameras are only thumbnails, so they needn't send more than this. */
export const LOW_BITRATE = 150_000;
const LOW_CAMERA: MediaTrackConstraints = {
  width: { ideal: 160 },
  height: { ideal: 120 },
  frameRate: { ideal: 10 },
};

const cameras = new WeakMap<MediaStreamTrack, { normal: MediaTrackConstraints; low: boolean }>();
const bitrates = new WeakMap<RTCRtpSender, number | undefined>();

/** Shrinks a camera's picture, or puts it back. If the browser refuses, the camera stays as it is. */
export async function limitCamera(track: MediaStreamTrack, low: boolean): Promise<void> {
  const camera = cameras.get(track) ?? { normal: {}, low: false };
  if (camera.low === low) return;
  try {
    if (!cameras.has(track)) {
      camera.normal = normalConstraints(track);
      cameras.set(track, camera);
    }
    camera.low = low;
    await track.applyConstraints(low ? { ...camera.normal, ...LOW_CAMERA } : camera.normal);
  } catch {
    camera.low = !low;
  }
}

/** With its size spelled out, as not every browser grows the picture back without being told to. */
function normalConstraints(track: MediaStreamTrack): MediaTrackConstraints {
  const { width, height, frameRate } = track.getSettings();
  const normal = { ...track.getConstraints() };
  if (width && height) {
    // An upright phone reports its picture turned, but is asked for it the usual way round.
    normal.width = { ideal: Math.max(width, height) };
    normal.height = { ideal: Math.min(width, height) };
  }
  if (frameRate) normal.frameRate = { ideal: frameRate };
  return normal;
}

/** Caps what a sender may use, or lifts the cap. Does nothing where the browser can't. */
export async function limitBitrate(sender: RTCRtpSender, low: boolean): Promise<void> {
  if (!low && !bitrates.has(sender)) return;
  try {
    const params = sender.getParameters();
    const encoding = params.encodings[0];
    if (low) {
      if (encoding.maxBitrate !== undefined && encoding.maxBitrate <= LOW_BITRATE) return;
      bitrates.set(sender, encoding.maxBitrate);
      encoding.maxBitrate = LOW_BITRATE;
    } else {
      const normal = bitrates.get(sender);
      if (normal === undefined) delete encoding.maxBitrate;
      else encoding.maxBitrate = normal;
    }
    await sender.setParameters(params);
    if (!low) bitrates.delete(sender);
  } catch {
    // Old browsers have neither method, and others may have nothing to cap yet.
  }
}
