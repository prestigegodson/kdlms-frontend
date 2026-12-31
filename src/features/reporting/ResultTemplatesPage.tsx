import { Copy, FileText, LayoutTemplate, Pencil, Play, School, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "@/api/client";
import {
  createResultTemplate,
  deleteResultTemplate,
  duplicateResultTemplate,
  listResultTemplates,
  publishResultTemplate,
  type ReportAssessmentMode,
  retireResultTemplate,
  type ResultTemplateSummary,
} from "@/api/resultTemplates";
import { listSchools, type SchoolView } from "@/api/schools";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { useAdminCan } from "@/auth/useAdminCan";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { StickySubHeader } from "@/components/ui/StickySubHeader";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { BASE_LEVELS } from "@/features/reporting/components/baseLevels";
import { starterLayoutsForMode } from "@/features/reporting/components/designer/starterLayouts";
import { TemplateAvailabilityModal } from "@/features/reporting/components/TemplateAvailabilityModal";
import { TemplateStageModal } from "@/features/reporting/components/TemplateStageModal";
import { TemplateStatusBadge } from "@/features/reporting/components/TemplateStatusBadge";
import { SchoolSelect } from "@/features/schools/components/SchoolSelect";

type ListState =
  | { kind: "loading" }
  | { kind: "loaded"; templates: ResultTemplateSummary[]; schools: SchoolView[] }
  | { kind: "error"; message: string };

/**
 * System-admin master result templates: list, create (opens the layout
 * designer for the new template), publish/retire, delete. A new template
 * starts from a chosen starter layout (Blank, or a mode-appropriate
 * prebuilt arrangement) the designer's canvas then rearranges freely - see
 * `TemplateDesignerPage` and `starterLayouts.ts`.
 */
export function ResultTemplatesPage() {
  const adminCan = useAdminCan();
  const canManage = adminCan("RESULT_TEMPLATE_MANAGE");
  const canViewSchools = adminCan("SCHOOL_VIEW");
  const navigate = useNavigate();
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [createOpen, setCreateOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retiring, setRetiring] = useState<ResultTemplateSummary | null>(null);
  const [deleting, setDeleting] = useState<ResultTemplateSummary | null>(null);
  const [changingStage, setChangingStage] = useState<ResultTemplateSummary | null>(null);
  const [changingAvailability, setChangingAvailability] = useState<ResultTemplateSummary | null>(
    null,
  );
  const [duplicating, setDuplicating] = useState<ResultTemplateSummary | null>(null);
  const [schoolFilter, setSchoolFilter] = useState("");

  function fetchTemplates() {
    Promise.all([listResultTemplates(0, 200), canViewSchools ? listSchools(0, 500) : null])
      .then(([page, schoolPage]) =>
        setState({ kind: "loaded", templates: page.content, schools: schoolPage?.content ?? [] }),
      )
      .catch((error: unknown) =>
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Failed to load templates",
        }),
      );
  }

  // Mount-only fetch: the initial state above is already "loading", so no synchronous
  // setState is needed here - only load() (used by user-triggered reloads below) resets it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- load() refetches after each change
  useEffect(fetchTemplates, []);

  function load() {
    setState({ kind: "loading" });
    fetchTemplates();
  }

  async function handlePublish(template: ResultTemplateSummary) {
    setActionError(null);
    try {
      await publishResultTemplate(template.id);
      load();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "That action failed");
    }
  }

  const schoolNameById = useMemo(() => {
    const map = new Map<string, string>();
    if (state.kind === "loaded") {
      for (const school of state.schools) {
        map.set(school.id, school.name);
      }
    }
    return map;
  }, [state]);

  const hasAnyBoundTemplate =
    state.kind === "loaded" && state.templates.some((template) => template.schoolId);

  function templateActions(template: ResultTemplateSummary): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];
    if (canManage) {
      items.push(
        {
          label: "Open designer",
          icon: LayoutTemplate,
          onSelect: () => navigate(`/admin/templates/${template.id}`),
        },
        { label: "Change stage", icon: Pencil, onSelect: () => setChangingStage(template) },
      );
      if (canViewSchools) {
        items.push({
          label: "Change school",
          icon: School,
          onSelect: () => setChangingAvailability(template),
        });
      }
      items.push({ label: "Duplicate", icon: Copy, onSelect: () => setDuplicating(template) });
    }
    if (adminCan("RESULT_TEMPLATE_PUBLISH")) {
      items.push(
        template.status !== "PUBLISHED"
          ? { label: "Publish", icon: Play, onSelect: () => handlePublish(template) }
          : { label: "Retire", icon: Play, onSelect: () => setRetiring(template) },
      );
    }
    if (canManage) {
      items.push({
        label: "Delete",
        icon: Trash2,
        variant: "danger",
        separated: true,
        onSelect: () => setDeleting(template),
      });
    }
    return items;
  }

  const visibleTemplates =
    state.kind === "loaded"
      ? state.templates.filter((template) => {
          if (!schoolFilter) {
            return true;
          }
          if (schoolFilter === "SHARED") {
            return !template.schoolId;
          }
          return template.schoolId === schoolFilter;
        })
      : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Result Templates"
        description="Design result-sheet templates schools personalize and use for their result reports."
        actions={canManage && <Button onClick={() => setCreateOpen(true)}>New template</Button>}
      />

      {actionError && <Alert variant="error">{actionError}</Alert>}

      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={7} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.templates.length === 0 && (
        <EmptyState
          icon={FileText}
          title="No result templates yet"
          description="Create a template to give schools a result sheet to personalize."
        />
      )}
      {state.kind === "loaded" && state.templates.length > 0 && hasAnyBoundTemplate && (
        <StickySubHeader>
          <FormField
            label="Availability"
            htmlFor="template-school-filter"
            className="min-w-0 flex-1 lg:max-w-xs"
            labelClassName="sr-only lg:not-sr-only"
          >
            <Select
              id="template-school-filter"
              value={schoolFilter}
              onChange={(event) => setSchoolFilter(event.target.value)}
            >
              <option value="">All templates</option>
              <option value="SHARED">Shared (all schools)</option>
              {state.schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {school.name}
                </option>
              ))}
            </Select>
          </FormField>
        </StickySubHeader>
      )}
      {state.kind === "loaded" && state.templates.length > 0 && (
        <Card className="p-0">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Name</TableHeaderCell>
                <TableHeaderCell>Mode</TableHeaderCell>
                <TableHeaderCell>Stage</TableHeaderCell>
                <TableHeaderCell>Availability</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Actions</TableHeaderCell>
                <TableHeaderCell></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleTemplates.map((template) => (
                <TableRow
                  key={template.id}
                  to={canManage ? `/admin/templates/${template.id}` : undefined}
                >
                  <TableCell label="Name" className="font-medium text-slate-900">
                    {template.name}
                  </TableCell>
                  <TableCell label="Mode">
                    {template.assessmentMode === "NUMERIC" ? "Numeric" : "Qualitative"}
                  </TableCell>
                  <TableCell label="Stage">{template.baseLevel ?? "Any"}</TableCell>
                  <TableCell label="Availability">
                    {template.schoolId ? (
                      <Badge variant="info">
                        {schoolNameById.get(template.schoolId) ??
                          (canViewSchools ? "Unknown school" : "One school")}
                      </Badge>
                    ) : (
                      <span className="text-slate-500">All schools</span>
                    )}
                  </TableCell>
                  <TableCell label="Status">
                    <TemplateStatusBadge status={template.status} />
                  </TableCell>
                  <TableCell
                    label="Actions"
                    // The row itself now navigates to the designer (TableRow's `to`) - stop
                    // propagation here so a click - or an Enter/Space press while the menu
                    // trigger has focus - doesn't also navigate the row.
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <div className="flex justify-end sm:justify-start">
                      <ActionMenu
                        items={templateActions(template)}
                        ariaLabel={`Actions for ${template.name}`}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {createOpen && (
        <CreateTemplateModal
          schools={state.kind === "loaded" ? state.schools : []}
          onClose={() => setCreateOpen(false)}
          onCreated={(templateId) => navigate(`/admin/templates/${templateId}`)}
        />
      )}

      {retiring && (
        <ConfirmDialog
          title="Retire this template?"
          message={`"${retiring.name}" will no longer be offered to schools for a new assignment. Schools already using it keep rendering against it.`}
          confirmLabel="Retire"
          onClose={() => setRetiring(null)}
          onConfirm={async () => {
            await retireResultTemplate(retiring.id);
            setRetiring(null);
            load();
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this template?"
          message={`"${deleting.name}" will be permanently deleted. This only works while no school has it assigned to a class.`}
          confirmLabel="Delete"
          variant="danger"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteResultTemplate(deleting.id);
            setDeleting(null);
            load();
          }}
        />
      )}
      {changingStage && (
        <TemplateStageModal
          template={changingStage}
          onClose={() => setChangingStage(null)}
          onSaved={() => {
            setChangingStage(null);
            load();
          }}
        />
      )}
      {changingAvailability && (
        <TemplateAvailabilityModal
          template={changingAvailability}
          schools={state.kind === "loaded" ? state.schools : []}
          onClose={() => setChangingAvailability(null)}
          onSaved={() => {
            setChangingAvailability(null);
            load();
          }}
        />
      )}
      {duplicating && (
        <DuplicateTemplateModal
          template={duplicating}
          schools={state.kind === "loaded" ? state.schools : []}
          onClose={() => setDuplicating(null)}
          onDuplicated={(templateId) => navigate(`/admin/templates/${templateId}`)}
        />
      )}
    </div>
  );
}

interface CreateTemplateModalProps {
  schools: SchoolView[];
  onClose: () => void;
  onCreated: (templateId: string) => void;
}

function CreateTemplateModal({ schools, onClose, onCreated }: CreateTemplateModalProps) {
  const canViewSchools = useAdminCan()("SCHOOL_VIEW");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [assessmentMode, setAssessmentMode] = useState<ReportAssessmentMode>("NUMERIC");
  const [baseLevel, setBaseLevel] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [starterId, setStarterId] = useState(starterLayoutsForMode("NUMERIC")[0].id);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableStarters = starterLayoutsForMode(assessmentMode);

  function handleModeChange(mode: ReportAssessmentMode) {
    setAssessmentMode(mode);
    setStarterId(starterLayoutsForMode(mode)[0].id);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const starter =
        availableStarters.find((option) => option.id === starterId) ?? availableStarters[0];
      const template = await createResultTemplate({
        name,
        description: description || undefined,
        assessmentMode,
        baseLevel: baseLevel || undefined,
        schoolId: schoolId || undefined,
        layout: starter.build(),
      });
      onCreated(template.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create template");
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="New template">
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="Name" htmlFor="template-name">
          <Input
            id="template-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        <FormField label="Description" htmlFor="template-description">
          <Input
            id="template-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </FormField>
        <FormField label="Assessment mode" htmlFor="template-mode">
          <Select
            id="template-mode"
            value={assessmentMode}
            onChange={(event) => handleModeChange(event.target.value as ReportAssessmentMode)}
          >
            <option value="NUMERIC">Numeric (scored)</option>
            <option value="QUALITATIVE">Qualitative (rated)</option>
          </Select>
        </FormField>
        <FormField label="Stage" htmlFor="template-base-level">
          <Select
            id="template-base-level"
            value={baseLevel}
            onChange={(event) => setBaseLevel(event.target.value)}
          >
            <option value="">Any stage sharing this mode</option>
            {BASE_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Start from" htmlFor="template-starter">
          <Select
            id="template-starter"
            value={starterId}
            onChange={(event) => setStarterId(event.target.value)}
          >
            {availableStarters.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        </FormField>
        {canViewSchools && (
          <FormField label="Available to" htmlFor="template-school">
            <SchoolSelect
              id="template-school"
              schools={schools}
              value={schoolId}
              onChange={setSchoolId}
              allOptionLabel="All schools"
            />
          </FormField>
        )}
        <p className="text-xs text-slate-500">
          The mode can't be changed after creation - a different shape needs a new template. The
          stage and the school it's available to can both be changed later (the school only while no
          school has it assigned to a class). The starter layout is just a starting point on the
          canvas - rearrange or clear it freely.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Creating…" : "Create and design"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface DuplicateTemplateModalProps {
  template: ResultTemplateSummary;
  schools: SchoolView[];
  onClose: () => void;
  onDuplicated: (templateId: string) => void;
}

/**
 * Copies `template`'s assessment mode and layout into a new `DRAFT`
 * template. Name/description/stage/availability are prefilled from the
 * source but are otherwise ordinary fields - the copy doesn't have to keep
 * them, only the mode and layout carry over.
 */
function DuplicateTemplateModal({
  template,
  schools,
  onClose,
  onDuplicated,
}: DuplicateTemplateModalProps) {
  const canViewSchools = useAdminCan()("SCHOOL_VIEW");
  const [name, setName] = useState(`Copy of ${template.name}`);
  const [description, setDescription] = useState(template.description ?? "");
  const [baseLevel, setBaseLevel] = useState(template.baseLevel ?? "");
  const [schoolId, setSchoolId] = useState(template.schoolId ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const copy = await duplicateResultTemplate(template.id, {
        name,
        description: description || undefined,
        baseLevel: baseLevel || undefined,
        schoolId: schoolId || undefined,
      });
      onDuplicated(copy.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to duplicate template");
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Duplicate template">
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <FormField label="Name" htmlFor="duplicate-template-name">
          <Input
            id="duplicate-template-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        <FormField label="Description" htmlFor="duplicate-template-description">
          <Input
            id="duplicate-template-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </FormField>
        <FormField label="Stage" htmlFor="duplicate-template-base-level">
          <Select
            id="duplicate-template-base-level"
            value={baseLevel}
            onChange={(event) => setBaseLevel(event.target.value)}
          >
            <option value="">Any stage sharing this mode</option>
            {BASE_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </Select>
        </FormField>
        {canViewSchools && (
          <FormField label="Available to" htmlFor="duplicate-template-school">
            <SchoolSelect
              id="duplicate-template-school"
              schools={schools}
              value={schoolId}
              onChange={setSchoolId}
              allOptionLabel="All schools"
            />
          </FormField>
        )}
        <p className="text-xs text-slate-500">
          The assessment mode ({template.assessmentMode === "NUMERIC" ? "Numeric" : "Qualitative"})
          and layout are copied from "{template.name}". The copy always starts as a Draft, with no
          schools assigned to it yet.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Duplicating…" : "Duplicate and design"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
