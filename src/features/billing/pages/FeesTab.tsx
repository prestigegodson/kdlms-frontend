import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteFee, type FeeView, listFees } from "@/api/billing";
import { ApiError } from "@/api/client";
import { can } from "@/auth/permissions";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { FeeFormModal } from "@/features/billing/components/FeeFormModal";
import { FeeOptInsModal } from "@/features/billing/components/FeeOptInsModal";
import { OtherPaymentItemsSection } from "@/features/billing/components/OtherPaymentItemsSection";
import { useAuthStore } from "@/stores/authStore";
import { useFeatureStore } from "@/stores/featureStore";

/** Only an optional STANDARD fee has opt-ins - a school-bus fee's pupils are its riders, managed on the Transport tab. */
function hasOptIns(fee: FeeView): boolean {
  return !fee.compulsory && fee.kind !== "TRANSPORT";
}

/**
 * The fee catalogue - a definition list, no amounts - and, below it, the "other payment" items
 * guardians can pay for outside any bill (D24). SCHOOL_ADMIN writes both; BRANCH_ADMIN reads only.
 */
export function FeesTab() {
  const role = useAuthStore((state) => state.user?.role);
  const entitled = useFeatureStore((state) => state.billing);
  const canManage = can.manageFees(role, entitled);

  const [fees, setFees] = useState<FeeView[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingFee, setEditingFee] = useState<FeeView | "new" | null>(null);
  const [deletingFee, setDeletingFee] = useState<FeeView | null>(null);
  const [viewingOptInsFee, setViewingOptInsFee] = useState<FeeView | null>(null);

  function load() {
    listFees()
      .then(setFees)
      .catch((err: unknown) =>
        setLoadError(err instanceof ApiError ? err.message : "Failed to load fees"),
      );
  }

  useEffect(load, []);

  // ConfirmDialog itself catches a rejection and renders it inline, staying open (the
  // LevelsPage.confirmDelete precedent) - the delete guard's 422 (a fee a recorded payment has
  // claimed) surfaces there rather than crashing the tab.
  async function confirmDelete(fee: FeeView) {
    await deleteFee(fee.id);
    setDeletingFee(null);
    load();
  }

  // Grouped into one ActionMenu, the ResultTemplatesPage convention. "Pupils" is read-only, so a
  // BRANCH_ADMIN sees it too; Edit/Delete stay SCHOOL_ADMIN-only.
  function feeActions(fee: FeeView): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];
    if (hasOptIns(fee)) {
      items.push({ label: "Pupils", icon: Users, onSelect: () => setViewingOptInsFee(fee) });
    }
    if (canManage) {
      items.push({ label: "Edit", icon: Pencil, onSelect: () => setEditingFee(fee) });
      items.push({
        label: "Delete",
        icon: Trash2,
        variant: "danger",
        separated: items.length > 0,
        onSelect: () => setDeletingFee(fee),
      });
    }
    return items;
  }

  if (loadError) {
    return <Alert variant="error">{loadError}</Alert>;
  }

  if (fees === null) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const showActions = canManage || fees.some(hasOptIns);

  return (
    <div className="space-y-4">
      {canManage && (
        <div className="flex justify-end">
          <Button
            data-tour="billing-add-fee"
            variant="accent"
            onClick={() => setEditingFee("new")}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add fee
          </Button>
        </div>
      )}

      {fees.length === 0 ? (
        <EmptyState
          title="No fees yet"
          description={
            canManage
              ? "Add your school's first fee - tuition, registration, or any other charge."
              : "Your school hasn't defined any fees yet."
          }
        />
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Name</TableHeaderCell>
              <TableHeaderCell>Applies</TableHeaderCell>
              <TableHeaderCell>Classes</TableHeaderCell>
              <TableHeaderCell>Compulsory</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              {showActions && <TableHeaderCell>Actions</TableHeaderCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {fees.map((fee) => (
              <TableRow key={fee.id}>
                <TableCell label="Name">
                  <span className="flex items-center gap-2">
                    {fee.name}
                    {fee.kind === "TRANSPORT" && <Badge variant="neutral">School bus</Badge>}
                    {fee.priceVariesByTerm && <Badge variant="neutral">Per term</Badge>}
                  </span>
                </TableCell>
                <TableCell label="Applies">
                  {fee.applicability === "TERMLY"
                    ? `Terms ${fee.termNumbers?.join(", ") ?? ""}`
                    : "Admission term"}
                </TableCell>
                <TableCell label="Classes">
                  {fee.kind === "TRANSPORT"
                    ? "Every class"
                    : fee.levels.map((level) => level.levelName).join(", ")}
                </TableCell>
                <TableCell label="Compulsory">
                  <Badge variant={fee.compulsory ? "brand" : "neutral"}>
                    {fee.compulsory ? "Compulsory" : "Optional"}
                  </Badge>
                </TableCell>
                <TableCell label="Status">
                  <Badge variant={fee.active ? "success" : "neutral"}>
                    {fee.active ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                {showActions && (
                  <TableCell label="Actions">
                    {feeActions(fee).length > 0 && (
                      <div className="flex justify-end sm:justify-start">
                        <ActionMenu items={feeActions(fee)} ariaLabel={`Actions for ${fee.name}`} />
                      </div>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {editingFee && (
        <FeeFormModal
          fee={editingFee === "new" ? undefined : editingFee}
          nextPosition={fees.length}
          onClose={() => setEditingFee(null)}
          onSaved={load}
        />
      )}

      {viewingOptInsFee && (
        <FeeOptInsModal fee={viewingOptInsFee} onClose={() => setViewingOptInsFee(null)} />
      )}

      {deletingFee && (
        <ConfirmDialog
          title="Delete fee"
          message={`Delete "${deletingFee.name}"? Its prices${
            deletingFee.kind === "TRANSPORT" ? " and routes" : ""
          } are removed too, and it disappears from every bill that uses it, including published ones. This can't be undone.`}
          confirmLabel="Delete"
          variant="danger"
          onConfirm={() => confirmDelete(deletingFee)}
          onClose={() => setDeletingFee(null)}
        />
      )}

      <div className="border-t border-slate-200 pt-6">
        <OtherPaymentItemsSection canManage={canManage} />
      </div>
    </div>
  );
}
