import { Package, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/api/client";
import {
  listMockExamPackages,
  type MockExamPackage,
  reactivateMockExamPackage,
  retireMockExamPackage,
} from "@/api/mockExams";
import type { BillingCycle, PackagePrice } from "@/api/packages";
import type { Page } from "@/api/types";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { useAdminCan } from "@/auth/useAdminCan";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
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
import { formatMoney, fromMinor } from "@/utils/currency";
import { MockExamPackageModal } from "./components/MockExamPackageModal";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; page: Page<MockExamPackage> }
  | { kind: "error"; message: string };

function priceList(prices: PackagePrice[], cycle: BillingCycle): string {
  const inCycle = prices.filter(({ billingCycle }) => billingCycle === cycle);
  return inCycle.length === 0
    ? "—"
    : inCycle
        .map(({ amountMinor, currency }) => formatMoney(fromMinor(amountMinor), currency))
        .join(", ");
}

/** The packages of exams learners can buy, active and retired. */
export function MockExamPackagesPage() {
  const adminCan = useAdminCan();
  const canManage = adminCan("MOCK_EXAM_PACKAGE_MANAGE");
  const [pageIndex, setPageIndex] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<MockExamPackage | "new" | null>(null);
  const [retiring, setRetiring] = useState<MockExamPackage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listMockExamPackages(pageIndex)
      .then((page) => {
        if (!cancelled) setState({ kind: "loaded", page });
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setState({
            kind: "error",
            message: getErrorMessage(caught, "Failed to load the packages"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pageIndex, reloadKey]);

  function reload() {
    setError(null);
    setReloadKey((key) => key + 1);
  }

  async function reactivate(item: MockExamPackage) {
    try {
      await reactivateMockExamPackage(item.id);
      reload();
    } catch (caught) {
      setError(getErrorMessage(caught, `Couldn't reactivate ${item.name}.`));
    }
  }

  function actions(item: MockExamPackage): ActionMenuItem[] {
    if (!canManage) return [];
    return [
      { label: "Edit", onSelect: () => setEditing(item) },
      item.status === "ACTIVE"
        ? { label: "Retire", onSelect: () => setRetiring(item) }
        : { label: "Reactivate", onSelect: () => void reactivate(item) },
    ];
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mock Exam Packages"
        description="What learners can buy: the exams in each package and its price."
        backTo={adminCan("MOCK_EXAM_VIEW") ? "/admin/mock-exams" : undefined}
        backLabel="Mock Exams"
        actions={
          canManage && (
            <Button onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" aria-hidden /> Add package
            </Button>
          )
        }
      />
      {error && <Alert variant="error">{error}</Alert>}
      {state.kind === "loading" && (
        <Card className="p-0">
          <TableSkeleton columns={6} />
        </Card>
      )}
      {state.kind === "error" && <Alert variant="error">{state.message}</Alert>}
      {state.kind === "loaded" && state.page.content.length === 0 && (
        <EmptyState
          icon={Package}
          title="No packages"
          description="Add one here. It goes on sale to learners as soon as it is saved."
        />
      )}
      {state.kind === "loaded" && state.page.content.length > 0 && (
        <>
          <Card className="p-0">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Name</TableHeaderCell>
                  <TableHeaderCell>Exams</TableHeaderCell>
                  <TableHeaderCell>Monthly</TableHeaderCell>
                  <TableHeaderCell>Yearly</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.page.content.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell label="Name" className="break-words font-medium text-slate-900">
                      {item.name}
                    </TableCell>
                    <TableCell label="Exams">
                      {item.exams.map(({ name }) => name).join(", ")}
                    </TableCell>
                    <TableCell label="Monthly">{priceList(item.prices, "MONTHLY")}</TableCell>
                    <TableCell label="Yearly">{priceList(item.prices, "ANNUAL")}</TableCell>
                    <TableCell label="Status">
                      {item.status === "ACTIVE" ? (
                        <Badge variant="success">On sale</Badge>
                      ) : (
                        <Badge>Retired</Badge>
                      )}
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

      {editing && (
        <MockExamPackageModal
          initial={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {retiring && (
        <ConfirmDialog
          title={`Retire ${retiring.name}?`}
          message="Learners can no longer buy it. Anyone already subscribed keeps access until their period ends."
          confirmLabel="Retire"
          onConfirm={async () => {
            await retireMockExamPackage(retiring.id);
            setRetiring(null);
            reload();
          }}
          onClose={() => setRetiring(null)}
        />
      )}
    </div>
  );
}
