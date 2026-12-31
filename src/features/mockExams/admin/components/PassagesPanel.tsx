import { BookOpen, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getErrorMessage } from "@/api/client";
import { deletePassage, listPassages, type MockPassageSummary } from "@/api/mockExams";
import type { Page } from "@/api/types";
import { useAdminCan } from "@/auth/useAdminCan";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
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
import { newPassageLink, newQuestionLink, passageLink } from "../poolLinks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<MockPassageSummary> }
  | { kind: "error"; message: string };

interface PassagesPanelProps {
  examId: string;
  subjectId: string;
}

/** The texts one exam and subject's questions share, newest first. */
export function PassagesPanel({ examId, subjectId }: PassagesPanelProps) {
  const canManage = useAdminCan()("MOCK_EXAM_CONTENT_MANAGE");
  const navigate = useNavigate();
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [deleting, setDeleting] = useState<MockPassageSummary | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listPassages(examId, subjectId, pageIndex)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the passages"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [examId, subjectId, pageIndex, reloadKey]);

  function reloadWithout() {
    if (state.kind === "loaded" && state.page.content.length === 1 && pageIndex > 0) {
      setPageIndex(pageIndex - 1);
    }
    setDeleting(null);
    setReloadKey((key) => key + 1);
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={() => void navigate(newPassageLink(examId, subjectId))}>
            <Plus className="h-4 w-4" aria-hidden /> Add passage
          </Button>
        </div>
      )}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={3} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.page.content.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="No passages"
          description="Add a text here, then link the questions about it."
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
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.page.content.map((passage) => (
                  <TableRow key={passage.id}>
                    <TableCell label="Title">
                      {canManage ? (
                        <Link
                          to={passageLink(passage.id)}
                          className="break-words font-medium text-slate-900 hover:underline"
                        >
                          {passage.title}
                        </Link>
                      ) : (
                        <span className="break-words font-medium text-slate-900">
                          {passage.title}
                        </span>
                      )}
                    </TableCell>
                    <TableCell label="Questions">{passage.questionCount}</TableCell>
                    <TableCell label="Actions">
                      {canManage && (
                        <ActionMenu
                          ariaLabel={`Actions for ${passage.title}`}
                          items={[
                            {
                              label: "Edit",
                              onSelect: () => void navigate(passageLink(passage.id)),
                            },
                            {
                              label: "Add question",
                              onSelect: () =>
                                void navigate(newQuestionLink(examId, subjectId, passage.id)),
                            },
                            {
                              label: "Delete",
                              variant: "danger",
                              separated: true,
                              onSelect: () => setDeleting(passage),
                            },
                          ]}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={state.page} onPageChange={setPageIndex} />
        </>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.title}?`}
          message="Only a passage no question uses, active or retired, can be deleted. This can't be undone."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={async () => {
            await deletePassage(deleting.id);
            reloadWithout();
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
