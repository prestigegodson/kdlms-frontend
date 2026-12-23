import {
  type LocalTrackPublication,
  type Participant,
  type Room,
  RoomEvent,
  Track,
  type TrackPublication,
  VideoQuality,
} from "livekit-client";
import { useEffect } from "react";
import { limitBitrate, limitCamera } from "./lowVideo";

/** Sends our own camera in a LiveKit room as a thumbnail for as long as `low` is true. */
export function useLowRoomVideo(room: Room, low: boolean): void {
  useEffect(() => {
    if (!low) return;
    const lower = () => limitRoomCamera(room, true);
    const onPublished = (publication: LocalTrackPublication) => {
      if (publication.source === Track.Source.Camera) lower();
    };
    // Turning the camera back on, or choosing another, can start a new track.
    const onUnmuted = (publication: TrackPublication, participant: Participant) => {
      if (participant === room.localParticipant && publication.source === Track.Source.Camera) {
        lower();
      }
    };
    const onDevice = (kind: MediaDeviceKind) => {
      if (kind === "videoinput") lower();
    };
    lower();
    room
      .on(RoomEvent.LocalTrackPublished, onPublished)
      .on(RoomEvent.TrackUnmuted, onUnmuted)
      .on(RoomEvent.ActiveDeviceChanged, onDevice);
    return () => {
      room
        .off(RoomEvent.LocalTrackPublished, onPublished)
        .off(RoomEvent.TrackUnmuted, onUnmuted)
        .off(RoomEvent.ActiveDeviceChanged, onDevice);
      limitRoomCamera(room, false);
    };
  }, [room, low]);
}

function limitRoomCamera(room: Room, low: boolean): void {
  const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
  if (!track) return;
  if (sendsSeveralSizes(track)) {
    track.setPublishingQuality(low ? VideoQuality.LOW : VideoQuality.HIGH);
    return;
  }
  // Not `restartTrack`: it stops the camera first, so a refusal would leave no video at all.
  void limitCamera(track.mediaStreamTrack, low);
  if (track.sender) void limitBitrate(track.sender, low);
}

function sendsSeveralSizes(track: { isSimulcast: boolean }): boolean {
  try {
    return track.isSimulcast;
  } catch {
    return false; // The browser can't say what it's sending.
  }
}
