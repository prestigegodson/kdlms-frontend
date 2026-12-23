import { Users } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/Switch";
import { type BoardSession, useBoardState } from "./boardSession";
import { Divider, ToolButton } from "./BoardToolbar";

/** The tutor's toolbar button for choosing which students may draw. */
export function DrawingPermissions({ session }: { session: BoardSession }) {
  const { learners, allowed } = useBoardState(session);
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <ToolButton
        label={allowed.size === 0 ? "Who can draw" : `Who can draw (${allowed.size} allowed)`}
        onClick={() => setChoosing(true)}
      >
        <Users className="h-5 w-5" aria-hidden="true" />
        {allowed.size > 0 && (
          <span className="ml-0.5 text-xs font-semibold" aria-hidden="true">
            {allowed.size}
          </span>
        )}
      </ToolButton>
      <Divider />
      <Modal open={choosing} onClose={() => setChoosing(false)} title="Who can draw" size="md">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-slate-600">
            Students you allow can draw, and erase what they drew. A student who leaves and comes
            back needs to be allowed again.
          </p>
          {learners.length === 0 ? (
            <p className="text-sm text-slate-700">No students are here yet.</p>
          ) : (
            learners.map(({ id, name }) => (
              <Switch
                key={id}
                label={name}
                checked={allowed.has(id)}
                onChange={(on) => session.setAllowed(id, on)}
              />
            ))
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={allowed.size === 0}
            onClick={() => session.stopAllDrawing()}
          >
            Stop all drawing
          </Button>
        </div>
      </Modal>
    </>
  );
}
