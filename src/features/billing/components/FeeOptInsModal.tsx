import { useEffect, useState } from "react";
import { type FeeOptInsView, type FeeView, listFeeOptIns } from "@/api/billing";
import { ApiError } from "@/api/client";
import { type AcademicSessionView, listSessions, listTerms, type TermView } from "@/api/sessions";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";

interface FeeOptInsModalProps {
  fee: FeeView;
  onClose: () => void;
}

/**
 * The pupils opted in to one optional fee, opened from the Fees tab's "Pupils" action. Opt-ins
 * are resolved per term (a term-scoped row overrides the student's standing one), so the modal
 * carries its own session + term picker, defaulting to the current term - the `LevelTermPicker`
 * `defaultCurrentSession` behaviour.
 */
export function FeeOptInsModal({ fee, onClose }: FeeOptInsModalProps) {
  const [sessions, setSessions] = useState<AcademicSessionView[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [terms, setTerms] = useState<TermView[]>([]);
  const [termId, setTermId] = useState("");
  // Keyed by the term it was fetched for, so a stale term's result is never shown while the next
  // one loads - derived during render rather than cleared from inside an effect.
  const [result, setResult] = useState<{
    termId: string;
    view?: FeeOptInsView;
    error?: string;
  } | null>(null);
  const current = result?.termId === termId ? result : null;
  const view = current?.view ?? null;
  const error = current?.error ?? null;

  useEffect(() => {
    listSessions(0, 50).then((page) => {
      setSessions(page.content);
      const currentSession = page.content.find((session) => session.current);
      if (currentSession) setSessionId(currentSession.id);
    });
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    listTerms(sessionId).then((fetchedTerms) => {
      setTerms(fetchedTerms);
      const preferred = fetchedTerms.find((term) => term.current) ?? fetchedTerms[0];
      setTermId(preferred?.id ?? "");
    });
  }, [sessionId]);

  useEffect(() => {
    if (!termId) return;
    let cancelled = false;
    listFeeOptIns(fee.id, termId)
      .then((fetched) => {
        if (!cancelled) setResult({ termId, view: fetched });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setResult({
            termId,
            error: err instanceof ApiError ? err.message : "Failed to load pupils",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fee.id, termId]);

  function changeSession(nextSessionId: string) {
    setSessionId(nextSessionId);
    setTerms([]);
    setTermId("");
  }

  return (
    <Modal open onClose={onClose} title={`Pupils · ${fee.name}`} size="xl">
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
          <FormField label="Session" htmlFor="fee-opt-ins-session">
            <Select
              id="fee-opt-ins-session"
              value={sessionId}
              onChange={(event) => changeSession(event.target.value)}
            >
              <option value="">Select a session…</option>
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Term" htmlFor="fee-opt-ins-term">
            <Select
              id="fee-opt-ins-term"
              value={termId}
              onChange={(event) => setTermId(event.target.value)}
              disabled={!sessionId}
            >
              <option value="">Select a term…</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        {error ? (
          <Alert variant="error">{error}</Alert>
        ) : !termId ? (
          <p className="text-sm text-slate-500">
            Select a session and term to see who has opted in.
          </p>
        ) : view === null ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : view.students.length === 0 ? (
          <EmptyState
            title="No pupils yet"
            description="No pupils have opted in to this fee for this term."
          />
        ) : (
          <>
            <p className="text-sm text-slate-600">
              {view.students.length} {view.students.length === 1 ? "pupil has" : "pupils have"}{" "}
              opted in.
            </p>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Pupil</TableHeaderCell>
                  <TableHeaderCell>Admission no.</TableHeaderCell>
                  <TableHeaderCell>Scope</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {view.students.map((student) => (
                  <TableRow key={student.studentId}>
                    <TableCell label="Pupil">{student.studentName}</TableCell>
                    <TableCell label="Admission no.">{student.admissionNumber ?? "—"}</TableCell>
                    <TableCell label="Scope">
                      <Badge variant={student.thisTermOnly ? "neutral" : "brand"}>
                        {student.thisTermOnly ? "This term only" : "Recurring"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </div>
    </Modal>
  );
}
