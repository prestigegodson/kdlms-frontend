import { BookOpen, Plus } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { getErrorMessage } from "@/api/client";
import {
  addCatalogItem,
  approveSuggestion,
  type CatalogItem,
  type CatalogKind,
  type CatalogStatus,
  getTutorFilters,
  listCatalogItems,
  MAX_CATALOG_NAME,
  mergeSuggestion,
  reactivateCatalogItem,
  rejectSuggestion,
  renameCatalogItem,
  retireCatalogItem,
} from "@/api/teaching";
import type { Page } from "@/api/types";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { useAdminCan } from "@/auth/useAdminCan";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { Tabs } from "@/components/ui/Tabs";
import { ExamLogoModal } from "@/features/creators/admin/ExamLogoModal";
import { ExamSubjectsModal } from "@/features/creators/admin/ExamSubjectsModal";
import { NameModal } from "@/features/creators/admin/NameModal";
import { ExamLogo } from "@/features/mockExams/components/ExamLogo";
import { formatLongDate, instantToLocalDate } from "@/utils/date";

const PAGE_SIZE = 20;

type Tab = CatalogKind | "SUGGESTIONS";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<CatalogItem> }
  | { kind: "error"; message: string };

type Dialog =
  | { kind: "add"; itemKind: CatalogKind }
  | { kind: "rename" | "subjects" | "logo" | "merge" | "reject" | "retire"; item: CatalogItem };

const NOUN: Record<CatalogKind, string> = { SUBJECT: "subject", EXAM: "exam" };
const KIND_LABEL: Record<CatalogKind, string> = { SUBJECT: "Subject", EXAM: "Exam" };

function subjectCount({ subjects }: CatalogItem): string {
  if (subjects.length === 0) return "Any subject";
  const optional = subjects.filter((subject) => subject.optional).length;
  return optional === 0 ? `${subjects.length}` : `${subjects.length} (${optional} optional)`;
}

/** The subjects and exams tutors pick from, and the ones they've suggested. */
export function TeachingCatalogPage() {
  const adminCan = useAdminCan();
  const canManage = adminCan("EXAM_CATALOG_MANAGE");
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("SUBJECT");
  const [listStatus, setListStatus] = useState<CatalogStatus>("ACTIVE");
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const suggestions = tab === "SUGGESTIONS";
  const kind = suggestions ? null : tab;
  const status = suggestions ? "PENDING" : listStatus;

  useEffect(() => {
    let cancelled = false;
    listCatalogItems(kind, status, pageIndex, PAGE_SIZE)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({ kind: "error", message: getErrorMessage(caught, "Failed to load the list") });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [kind, status, pageIndex, reloadKey]);

  /** Another list is about to load, so the current rows no longer apply. */
  function showList(nextTab: Tab, nextStatus: CatalogStatus) {
    if (nextTab === tab && nextStatus === listStatus) return;
    setTab(nextTab);
    setListStatus(nextStatus);
    setPageIndex(0);
    setError(null);
    setState({ kind: "loading" });
  }

  function reload() {
    setDialog(null);
    setError(null);
    setReloadKey((key) => key + 1);
  }

  /** Reloads after an item left this list, stepping back if it was the last on its page. */
  function reloadWithout() {
    if (state.kind === "loaded" && state.page.content.length === 1 && pageIndex > 0) {
      setPageIndex(pageIndex - 1);
    }
    reload();
  }

  async function run(action: Promise<unknown>) {
    setError(null);
    try {
      await action;
      reloadWithout();
    } catch (caught) {
      setError(getErrorMessage(caught, "That action failed"));
    }
  }

  function actions(item: CatalogItem): ActionMenuItem[] {
    const rename: ActionMenuItem[] = canManage
      ? [{ label: "Rename", onSelect: () => setDialog({ kind: "rename", item }) }]
      : [];
    const topics: ActionMenuItem[] =
      adminCan("MOCK_EXAM_VIEW") &&
      item.kind === "EXAM" &&
      item.subjects.some((subject) => subject.status === "ACTIVE")
        ? [
            {
              label: "Topics",
              onSelect: () => void navigate(`/admin/teaching-catalog/${item.id}/topics`),
            },
          ]
        : [];
    switch (item.status) {
      case "ACTIVE":
        if (!canManage) return topics;
        return [
          ...(item.kind === "EXAM"
            ? [
                {
                  label: "Set subjects",
                  onSelect: () => setDialog({ kind: "subjects", item }),
                },
                ...topics,
                { label: "Set logo", onSelect: () => setDialog({ kind: "logo", item }) },
              ]
            : []),
          ...rename,
          { label: "Retire", onSelect: () => setDialog({ kind: "retire", item }) },
        ];
      case "RETIRED":
        if (!canManage) return [];
        return [
          ...rename,
          { label: "Reactivate", onSelect: () => void run(reactivateCatalogItem(item.id)) },
        ];
      case "PENDING":
        if (!adminCan("EXAM_CATALOG_REVIEW")) return rename;
        return [
          { label: "Approve", onSelect: () => void run(approveSuggestion(item.id)) },
          ...rename,
          { label: "Merge", onSelect: () => setDialog({ kind: "merge", item }) },
          {
            label: "Reject",
            variant: "danger",
            separated: true,
            onSelect: () => setDialog({ kind: "reject", item }),
          },
        ];
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subjects & Exams"
        description="What tutors can choose from, and what they've suggested."
        actions={
          canManage &&
          kind && (
            <Button onClick={() => setDialog({ kind: "add", itemKind: kind })}>
              <Plus className="h-4 w-4" aria-hidden /> Add {NOUN[kind]}
            </Button>
          )
        }
      />
      <Tabs
        ariaLabel="Subjects and exams"
        value={tab}
        onChange={(next) => showList(next, "ACTIVE")}
        items={[
          { value: "SUBJECT", label: "Subjects" },
          { value: "EXAM", label: "Exams" },
          { value: "SUGGESTIONS", label: "Suggestions" },
        ]}
      />
      {!suggestions && (
        <FormField
          label="Status"
          htmlFor="catalog-status"
          className="w-40"
          labelClassName="sr-only"
        >
          <Select
            id="catalog-status"
            value={listStatus}
            onChange={(event) => showList(tab, event.target.value as CatalogStatus)}
          >
            <option value="ACTIVE">Active</option>
            <option value="RETIRED">Retired</option>
          </Select>
        </FormField>
      )}

      {error && <Alert variant="error">{error}</Alert>}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={tab === "EXAM" ? 4 : 3} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.page.content.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title={suggestions ? "No suggestions" : "Nothing here"}
          description={
            suggestions
              ? "Subjects and exams tutors suggest will wait here for your decision."
              : `No ${listStatus === "ACTIVE" ? "active" : "retired"} ${tab === "EXAM" ? "exams" : "subjects"}.`
          }
        />
      )}
      {state.kind === "loaded" && state.page.content.length > 0 && (
        <>
          <Card className="p-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Name</TableHeaderCell>
                  {suggestions && <TableHeaderCell>Type</TableHeaderCell>}
                  {tab === "EXAM" && <TableHeaderCell>Subjects</TableHeaderCell>}
                  <TableHeaderCell>{suggestions ? "Suggested" : "Added"}</TableHeaderCell>
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.page.content.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell label="Name">
                      <span className="inline-flex items-center">
                        <ExamLogo
                          examId={item.id}
                          logoFileId={item.logoFileId}
                          size="sm"
                          className="mr-3"
                        />
                        <span className="font-medium text-slate-900">{item.name}</span>
                      </span>
                    </TableCell>
                    {suggestions && (
                      <TableCell label="Type">
                        <Badge>{KIND_LABEL[item.kind]}</Badge>
                      </TableCell>
                    )}
                    {tab === "EXAM" && <TableCell label="Subjects">{subjectCount(item)}</TableCell>}
                    <TableCell label={suggestions ? "Suggested" : "Added"}>
                      {formatLongDate(instantToLocalDate(item.createdAt))}
                    </TableCell>
                    <TableCell label="Actions">
                      <ActionMenu items={actions(item)} ariaLabel={`Actions for ${item.name}`} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={state.page} onPageChange={setPageIndex} />
        </>
      )}

      {dialog?.kind === "add" && (
        <NameModal
          title={`Add ${NOUN[dialog.itemKind]}`}
          maxLength={MAX_CATALOG_NAME}
          onSave={(name) => addCatalogItem(dialog.itemKind, name)}
          onSaved={reload}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "rename" && (
        <NameModal
          title={`Rename ${dialog.item.name}`}
          initialName={dialog.item.name}
          maxLength={MAX_CATALOG_NAME}
          onSave={(name) => renameCatalogItem(dialog.item.id, name)}
          onSaved={reload}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "subjects" && (
        <ExamSubjectsModal exam={dialog.item} onSaved={reload} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "logo" && (
        <ExamLogoModal exam={dialog.item} onSaved={reload} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "merge" && (
        <MergeModal item={dialog.item} onMerged={reloadWithout} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "retire" && (
        <ConfirmDialog
          title={`Retire ${dialog.item.name}?`}
          message="Tutors who already have it keep it, but it stops showing publicly and can't be picked. You can reactivate it later."
          confirmLabel="Retire"
          onConfirm={async () => {
            await retireCatalogItem(dialog.item.id);
            reloadWithout();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "reject" && (
        <ConfirmDialog
          title={`Reject ${dialog.item.name}?`}
          message="It is removed from the profile of every tutor using it, and they are emailed. This can't be undone."
          confirmLabel="Reject"
          variant="danger"
          onConfirm={async () => {
            await rejectSuggestion(dialog.item.id);
            reloadWithout();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

interface MergeModalProps {
  item: CatalogItem;
  onMerged: () => void;
  onClose: () => void;
}

function MergeModal({ item, onMerged, onClose }: MergeModalProps) {
  const [targets, setTargets] = useState<{ id: string; name: string }[] | null>(null);
  const [targetId, setTargetId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTutorFilters()
      .then((filters) => {
        if (!cancelled) setTargets(item.kind === "EXAM" ? filters.exams : filters.subjects);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(getErrorMessage(caught, "Failed to load the list"));
      });
    return () => {
      cancelled = true;
    };
  }, [item.kind]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await mergeSuggestion(item.id, targetId);
      onMerged();
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't merge the suggestion."));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Merge ${item.name}`} size="md">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-700">
          Tutors using this suggestion are moved to the {NOUN[item.kind]} you choose, and emailed.
          This can't be undone.
        </p>
        <FormField label="Merge into" htmlFor="catalog-merge-target">
          <Select
            id="catalog-merge-target"
            required
            disabled={targets === null}
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
          >
            <option value="">
              {targets === null && !error ? "Loading…" : `Choose the ${NOUN[item.kind]}…`}
            </option>
            {targets?.map((target) => (
              <option key={target.id} value={target.id}>
                {target.name}
              </option>
            ))}
          </Select>
        </FormField>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!targetId}>
            Merge
          </Button>
        </div>
      </form>
    </Modal>
  );
}
