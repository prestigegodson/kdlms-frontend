import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as billingApi from "@/api/billing";
import type { FeeView } from "@/api/billing";
import * as sessionsApi from "@/api/sessions";
import type { AcademicSessionView, TermView } from "@/api/sessions";
import { FeeOptInsModal } from "@/features/billing/components/FeeOptInsModal";

vi.mock("@/api/billing", async () => {
  const actual = await vi.importActual<typeof import("@/api/billing")>("@/api/billing");
  return { ...actual, listFeeOptIns: vi.fn() };
});

vi.mock("@/api/sessions", async () => {
  const actual = await vi.importActual<typeof import("@/api/sessions")>("@/api/sessions");
  return { ...actual, listSessions: vi.fn(), listTerms: vi.fn() };
});

const SWIMMING: FeeView = {
  id: "fee-2",
  kind: "STANDARD",
  name: "Swimming",
  description: null,
  applicability: "TERMLY",
  termNumbers: [1, 2, 3],
  levels: [{ levelId: "level-1", levelName: "Primary" }],
  compulsory: false,
  active: true,
  position: 1,
  priceVariesByTerm: false,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const SESSION: AcademicSessionView = {
  id: "session-1",
  schoolId: "school-1",
  name: "2026/2027",
  startDate: "2026-09-01",
  endDate: null,
  current: true,
};

function term(id: string, termNumber: number, current: boolean): TermView {
  return {
    id,
    schoolId: "school-1",
    sessionId: "session-1",
    termNumber,
    name: `Term ${termNumber}`,
    startDate: "2026-09-01",
    endDate: "2026-12-15",
    current,
  };
}

describe("FeeOptInsModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sessionsApi.listSessions).mockResolvedValue({
      content: [SESSION],
      totalElements: 1,
      totalPages: 1,
      number: 0,
      size: 50,
    });
    vi.mocked(sessionsApi.listTerms).mockResolvedValue([
      term("term-1", 1, true),
      term("term-2", 2, false),
    ]);
  });

  it("lists the opted-in pupils for the current term with their scope", async () => {
    vi.mocked(billingApi.listFeeOptIns).mockResolvedValue({
      feeId: "fee-2",
      feeName: "Swimming",
      termId: "term-1",
      students: [
        {
          studentId: "s-1",
          studentName: "Ada Okafor",
          admissionNumber: "ADM-1",
          thisTermOnly: true,
        },
        {
          studentId: "s-2",
          studentName: "Zainab Bello",
          admissionNumber: "ADM-2",
          thisTermOnly: false,
        },
      ],
    });

    render(<FeeOptInsModal fee={SWIMMING} onClose={() => {}} />);

    const dialog = await screen.findByRole("dialog", { name: "Pupils · Swimming" });
    expect(await within(dialog).findByText("Ada Okafor")).toBeInTheDocument();
    expect(billingApi.listFeeOptIns).toHaveBeenCalledWith("fee-2", "term-1");
    expect(
      within(screen.getByText("Ada Okafor").closest("tr")!).getByText("This term only"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByText("Zainab Bello").closest("tr")!).getByText("Recurring"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("2 pupils have opted in.")).toBeInTheDocument();
  });

  it("refetches when the term changes and shows an empty state", async () => {
    vi.mocked(billingApi.listFeeOptIns).mockResolvedValue({
      feeId: "fee-2",
      feeName: "Swimming",
      termId: "term-1",
      students: [],
    });
    const user = userEvent.setup();

    render(<FeeOptInsModal fee={SWIMMING} onClose={() => {}} />);

    expect(
      await screen.findByText("No pupils have opted in to this fee for this term."),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Term"), "term-2");
    await waitFor(() => expect(billingApi.listFeeOptIns).toHaveBeenCalledWith("fee-2", "term-2"));
  });
});
