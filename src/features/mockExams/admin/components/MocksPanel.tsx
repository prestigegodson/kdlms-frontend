import { ClipboardList, Plus } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getErrorMessage } from "@/api/client";
import { listMocks, type MockExamSummary, publishMock, unpublishMock } from "@/api/mockExams";
import type { Page } from "@/api/types";
import { useAdminCan } from "@/auth/useAdminCan";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { mockLink, newMockLink } from "../poolLinks";

// Lazy-loaded because the quiz player pulls in KaTeX.
const SamplePaperModal = lazy(() =>
  import("./SamplePaperModal").then((module) => ({ default: module.SamplePaperModal })),
);

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<MockExamSummary> }
  | { kind: "error"; message: string };

interface MocksPanelProps {
  examId: string;
  subjectId: string;
}

/** The mock exams drawn from one exam and subject's questions, newest first. */
export function MocksPanel({ examId, subjectId }: MocksPanelProps) {
  const adminCan = useAdminCan();
  const canManage = adminCan("MOCK_EXAM_MANAGE");
  const navigate = useNavigate();
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [previewing, setPreviewing] = useState<MockExamSummary | null>(null);
  const [unpublishing, setUnpublishing] = useState<MockExamSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listMocks(examId, subjectId, pageIndex)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the mock exams"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [examId, subjectId, pageIndex, reloadKey]);

  async function publish(mock: MockExamSummary) {
    setError(null);
    try {
      await publishMock(mock.id);
      setReloadKey((key) => key + 1);
    } catch (caught) {
      setError(getErrorMessage(caught, `Couldn't publish ${mock.title}.`));
    }
  }

  function actions(mock: MockExamSummary): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      { label: "Preview a sample paper", onSelect: () => setPreviewing(mock) },
    ];
    if (canManage) {
      items.unshift({ label: "Edit", onSelect: () => void navigate(mockLink(mock.id)) });
    }
    if (adminCan("MOCK_EXAM_PUBLISH")) {
      items.push(
        mock.status === "DRAFT"
          ? { label: "Publish", onSelect: () => void publish(mock) }
          : { label: "Unpublish", onSelect: () => setUnpublishing(mock) },
      );
    }
    return items;
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={() => void navigate(newMockLink(examId, subjectId))}>
            <Plus className="h-4 w-4" aria-hidden /> Add mock exam
          </Button>
        </div>
      )}
      {error && <Alert variant="error">{error}</Alert>}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={5} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.page.content.length === 0 && (
        <EmptyState
          icon={ClipboardList}
          title="No mock exams"
          description="Add one here. Its questions are drawn from this exam and subject."
        />
      )}
      {state.kind === "loaded" && state.page.content.length > 0 && (
        <>
          <Card className="p-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Title</TableHeaderCell>
                  <TableHeaderCell>Questions</TableHeaderCell>
                  <TableHeaderCell>Minutes</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.page.content.map((mock) => (
                  <TableRow key={mock.id}>
                    <TableCell label="Title">
                      {canManage ? (
                        <Link
                          to={mockLink(mock.id)}
                          className="break-words font-medium text-slate-900 hover:underline"
                        >
                          {mock.title}
                        </Link>
                      ) : (
                        <span className="break-words font-medium text-slate-900">{mock.title}</span>
                      )}
                      {mock.free && (
                        <Badge variant="info" className="ml-2">
                          Free
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell label="Questions">{mock.questionCount}</TableCell>
                    <TableCell label="Minutes">{mock.durationMinutes}</TableCell>
                    <TableCell label="Status">
                      {mock.status === "PUBLISHED" ? (
                        <Badge variant="success">Published</Badge>
                      ) : (
                        <Badge>Draft</Badge>
                      )}
                    </TableCell>
                    <TableCell label="Actions">
                      <ActionMenu items={actions(mock)} ariaLabel={`Actions for ${mock.title}`} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={state.page} onPageChange={setPageIndex} />
        </>
      )}

      {previewing && (
        <Suspense fallback={null}>
          <SamplePaperModal mockId={previewing.id} onClose={() => setPreviewing(null)} />
        </Suspense>
      )}
      {unpublishing && (
        <ConfirmDialog
          title={`Unpublish ${unpublishing.title}?`}
          message="It goes back to being a draft. You can publish it again later."
          confirmLabel="Unpublish"
          onConfirm={async () => {
            await unpublishMock(unpublishing.id);
            setUnpublishing(null);
            setError(null);
            setReloadKey((key) => key + 1);
          }}
          onClose={() => setUnpublishing(null)}
        />
      )}
    </div>
  );
}
