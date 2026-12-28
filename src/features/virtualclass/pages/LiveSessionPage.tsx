import "@livekit/components-styles";
import "./liveSession.css";
import {
  LiveKitRoom,
  PreJoin,
  VideoConference,
  useRoomContext,
  type LocalUserChoices,
} from "@livekit/components-react";
import {
  DisconnectReason,
  type LocalTrackPublication,
  type RemoteParticipant,
  RoomEvent,
  Track,
} from "livekit-client";
import { ArrowLeft, Eye, PenLine } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  endLiveSession,
  joinLiveSession,
  parseSessionEnding,
  type JoinView,
} from "@/api/liveSessions";
import { can } from "@/auth/permissions";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { homePathForRole } from "@/routes/roleHome";
import { LessonEndedView } from "../components/LessonEndedView";
import { useAuthStore } from "@/stores/authStore";
import { EndLessonDialog, SaveAfterCall } from "../whiteboard/BoardSaving";
import { type BoardSaver, useBoardSaver } from "../whiteboard/boardSaver";
import { useBoardOpen, useBoardSession } from "../whiteboard/boardSession";
import { LiveKitTransport } from "../whiteboard/livekitTransport";
import { useLowRoomVideo } from "../whiteboard/useLowRoomVideo";
// Not loaded lazily: a failed load would refresh the page and leave the session.
import { Whiteboard } from "../whiteboard/Whiteboard";

/**
 * A virtual class's live session (creators.md Phase C6, §9). A creator or learner first checks
 * their camera and microphone (LiveKit's `PreJoin`); a guardian joins as an observer with nothing
 * to publish, so skips it. Joining asks the server for a token - which decides whether this caller
 * may enter this session now - and then connects to LiveKit's `VideoConference`. The creator can
 * also end the session for everyone, after confirming. Leaving returns to the portal home; the room
 * closing under a participant (ended by the creator, or at the plan's session length) shows that
 * the session has ended. So does leaving as a tutor whose whiteboard isn't saved, to offer to save it.
 */
export function LiveSessionPage() {
  const { occurrenceId = "" } = useParams();
  const role = useAuthStore((state) => state.user?.role);
  const navigate = useNavigate();
  const home = role ? homePathForRole(role) : "/login";
  const canPublish = can.publishInLiveSession(role);
  const [session, setSession] = useState<JoinView | null>(null);
  const [choices, setChoices] = useState<LocalUserChoices | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The room goes when this is set, and the board may still need saving. */
  const [ended, setEnded] = useState<{ left: boolean; saver: BoardSaver | null } | null>(null);
  const saverRef = useRef<BoardSaver | null>(null);
  const connectedAt = useRef<number | null>(null);
  const [endedDurationMs, setEndedDurationMs] = useState<number | null>(null);

  const enter = useCallback(
    async (userChoices: LocalUserChoices | null) => {
      setJoining(true);
      setError(null);
      try {
        const joined = await joinLiveSession(occurrenceId);
        setChoices(userChoices);
        setSession(joined);
      } catch (err) {
        setError(getErrorMessage(err, "We couldn't open this session."));
      } finally {
        setJoining(false);
      }
    },
    [occurrenceId],
  );

  if (ended) {
    if (session) {
      return (
        <LessonEndedView
          className={session.className}
          peerName={null}
          peerRole={null}
          scheduledStart={session.scheduledStart}
          scheduledEnd={session.scheduledEnd}
          mode="group"
          watched={session.role === "GUARDIAN"}
          tone={ended.left ? "left" : "complete"}
          title={ended.left ? "You left the session" : "Session ended"}
          message={
            ended.left
              ? "Save your whiteboard before you go."
              : session.role === "CREATOR"
                ? "The session has ended for everyone."
                : "The tutor ended the session for everyone."
          }
          durationMs={endedDurationMs}
          home={home}
        >
          {ended.saver && <SaveAfterCall saver={ended.saver} />}
        </LessonEndedView>
      );
    }
    return (
      <div className="min-h-dvh bg-slate-50 px-4 py-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          <h1 className="font-display text-xl font-semibold text-slate-900">Live session</h1>
          <Card>
            <p className="text-sm text-slate-700">This session has ended.</p>
            <Link
              to={home}
              className="mt-4 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
            </Link>
          </Card>
        </div>
      </div>
    );
  }

  if (session) {
    const audio =
      canPublish && choices?.audioEnabled
        ? { deviceId: choices.audioDeviceId || undefined }
        : false;
    const video =
      canPublish && choices?.videoEnabled
        ? { deviceId: choices.videoDeviceId || undefined }
        : false;
    return (
      <LiveKitRoom
        // Always set for a Platform Video Conferencing session - the only kind that reaches this page.
        serverUrl={session.serverUrl ?? undefined}
        token={session.token ?? undefined}
        connect
        onConnected={() => {
          if (connectedAt.current === null) connectedAt.current = Date.now();
        }}
        audio={audio}
        video={video}
        onDisconnected={(reason) => {
          const closed = reason === DisconnectReason.ROOM_DELETED;
          if (closed || saverRef.current?.getState().dirty) {
            setEndedDurationMs(
              connectedAt.current === null ? null : Date.now() - connectedAt.current,
            );
            setEnded({ left: !closed, saver: saverRef.current });
          } else {
            navigate(home);
          }
        }}
        onError={(err) => setError(err.message)}
        data-lk-theme="default"
        className="flex flex-col"
        // Inline, not `h-dvh`: LiveKit's unlayered `.lk-room-container{height:100%}` beats Tailwind's
        // layered utilities, and 100% of an auto-height #root collapses the room to its content.
        style={{ height: "100dvh" }}
      >
        <Room session={session} saverRef={saverRef} onEnded={() => navigate(home)} />
      </LiveKitRoom>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 px-4 py-6">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <Link
          to={home}
          className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </Link>
        <h1 className="font-display text-xl font-semibold text-slate-900">Live session</h1>
        {error && <Alert variant="error">{error}</Alert>}
        {canPublish ? (
          <Card>
            <p className="mb-3 text-sm text-slate-600">
              Check your camera and microphone, then join.
            </p>
            <div data-lk-theme="default" className="rounded-md [&_#username]:hidden">
              <PreJoin
                joinLabel={joining ? "Joining…" : "Join session"}
                persistUserChoices={false}
                // PreJoin's default validation requires a username, but the field is hidden (the
                // server names the participant), so it would keep the join button disabled forever.
                onValidate={() => !joining}
                onSubmit={(values) => void enter(values)}
                onError={(err) => setError(err.message)}
              />
            </div>
          </Card>
        ) : (
          <Card>
            <p className="text-sm text-slate-700">
              You'll watch this session as an observer: you can see and hear the class, but your
              camera and microphone stay off.
            </p>
            <Button
              type="button"
              className="mt-4"
              loading={joining}
              onClick={() => void enter(null)}
            >
              Watch session
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}

/** Inside the connected room: the video conference, and the whiteboard beside it when it's open. */
function Room({
  session,
  saverRef,
  onEnded,
}: {
  session: JoinView;
  saverRef: RefObject<BoardSaver | null>;
  onEnded: () => void;
}) {
  const room = useRoomContext();
  const creator = session.role === "CREATOR";
  const [transport] = useState(() => new LiveKitTransport(room));
  const board = useBoardSession(transport, creator);
  const boardOpen = useBoardOpen(board);
  const saver = useBoardSaver(board, session);
  useEffect(() => {
    saverRef.current = saver;
  }, [saverRef, saver]);
  useLowRoomVideo(room, boardOpen);
  const [confirmingEnd, setConfirmingEnd] = useState(false);

  // The tutor shows either the board or their screen.
  useEffect(() => {
    const onPublished = (publication: LocalTrackPublication) => {
      if (publication.source === Track.Source.ScreenShare) board.close();
    };
    room.on(RoomEvent.LocalTrackPublished, onPublished);
    return () => {
      room.off(RoomEvent.LocalTrackPublished, onPublished);
    };
  }, [room, board]);

  const toggleBoard = () => {
    if (boardOpen) {
      board.close();
      return;
    }
    if (room.localParticipant.isScreenShareEnabled) {
      void room.localParticipant.setScreenShareEnabled(false);
    }
    board.open();
  };

  return (
    <>
      {/* `theme-light` goes on our own parts, not on LiveKitRoom: LiveKit sets its own colours there. */}
      <header className="theme-light flex items-center justify-between gap-3 px-4 py-2 text-sm text-white">
        <span className="truncate font-medium">{session.className}</span>
        {session.role === "GUARDIAN" && (
          <span className="inline-flex items-center gap-1 text-slate-300">
            <Eye className="h-4 w-4" aria-hidden="true" /> Watching
          </span>
        )}
        {creator && (
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={toggleBoard}>
              <PenLine className="h-4 w-4" aria-hidden="true" />
              {boardOpen ? "Close whiteboard" : "Open whiteboard"}
            </Button>
            <Button type="button" variant="danger" size="sm" onClick={() => setConfirmingEnd(true)}>
              End for everyone
            </Button>
          </div>
        )}
      </header>
      {confirmingEnd && (
        <EndLessonDialog
          saver={saver}
          title="End session for everyone?"
          message="Everyone in the room will be disconnected and the session can't be rejoined."
          confirmLabel="End session"
          onEnd={async () => {
            await endLiveSession(session.occurrenceId);
            onEnded();
          }}
          onClose={() => setConfirmingEnd(false)}
        />
      )}
      <SessionEndingNotice />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {boardOpen && (
          <div className="theme-light min-h-0 min-w-0 flex-1 text-slate-900">
            <Whiteboard session={board} saver={saver} />
          </div>
        )}
        {/* Always the second child, so opening the board never remounts it or interrupts the sound. */}
        <div className={boardOpen ? "live-room-beside-board" : "min-h-0 flex-1"}>
          <VideoConference />
        </div>
      </div>
    </>
  );
}

/** The server's "5 minutes left" data message (the plan's session length), shown over the room. */
function SessionEndingNotice() {
  const room = useRoomContext();
  const [minutesLeft, setMinutesLeft] = useState<number | null>(null);
  useEffect(() => {
    const onData = (
      payload: Uint8Array,
      participant?: RemoteParticipant,
      _kind?: unknown,
      topic?: string,
    ) => {
      // The server is nobody in the room and gives no topic. The whiteboard's messages have both.
      if (participant || topic) return;
      const ending = parseSessionEnding(payload);
      if (ending) setMinutesLeft(ending.minutesLeft);
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);
  if (minutesLeft === null) {
    return null;
  }
  return (
    <div className="theme-light px-4 pb-2">
      <Alert variant="warning">
        This session ends in about {minutesLeft} minutes - your plan's session length is almost up.
      </Alert>
    </div>
  );
}
