import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as packagesApi from "@/api/packages";
import type { PackageView } from "@/api/packages";
import * as tutorCurrenciesApi from "@/api/tutorCurrencies";
import { PackagesPage } from "@/features/packages/PackagesPage";
import { signInAsSystemAdmin } from "@/test/systemAdmin";

beforeEach(() => signInAsSystemAdmin());

vi.mock("@/api/tutorCurrencies");
vi.mock("@/api/packages", async () => {
  const actual = await vi.importActual<typeof import("@/api/packages")>("@/api/packages");
  return {
    ...actual,
    listPackages: vi.fn(),
    createPackage: vi.fn(),
    updatePackage: vi.fn(),
    retirePackage: vi.fn(),
    reactivatePackage: vi.fn(),
  };
});

const STARTER_PACKAGE: PackageView = {
  id: "pkg-1",
  name: "Starter",
  description: undefined,
  billingCycle: "MONTHLY",
  audience: "SCHOOL",
  free: false,
  prices: [{ currency: "NGN", billingCycle: "MONTHLY", amountMinor: 50_000 }],
  multiBranch: false,
  branchLimit: 1,
  activeStudentLimit: 50,
  maxClasses: null,
  maxStudentsPerClass: null,
  maxSessionMinutes: null,
  maxParticipantsPerSession: null,
  maxMonthlySessionHours: null,
  takeHomeQuiz: false,
  onDemandLearning: false,
  communication: false,
  timetable: false,
  lessonNotes: false,
  aiLessonNotes: false,
  aiGenerationLimit: 0,
  billing: false,
  learningMedia: false,
  studentLogins: false,
  guardianAccess: false,
  interactiveQuestions: false,
  interactiveVideo: false,
  platformVideo: false,
  staffAttendance: false,
  studentInsights: false,
  aiRemarks: false,
  aiAgent: false,
  aiAgentMessageLimit: 0,
  newsletters: false,
  status: "ACTIVE",
};

const FREE_PLAN: PackageView = {
  ...STARTER_PACKAGE,
  id: "pkg-free",
  name: "Free",
  audience: "CREATOR",
  free: true,
  prices: [],
  activeStudentLimit: null,
  maxClasses: 1,
  maxStudentsPerClass: 10,
};

function mockList(packages: PackageView[]) {
  vi.mocked(packagesApi.listPackages).mockResolvedValue({
    content: packages,
    totalElements: packages.length,
    totalPages: 1,
    number: 0,
    size: 20,
  });
}

describe("PackagesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(tutorCurrenciesApi.getTutorCurrencies).mockResolvedValue({
      enabled: ["NGN", "GHS", "ZAR", "KES", "USD"],
      defaultCurrency: "NGN",
      supported: ["NGN", "GHS", "ZAR", "KES", "USD"],
    });
  });

  it("lists school packages with their price and status", async () => {
    mockList([STARTER_PACKAGE]);

    render(<PackagesPage />);

    expect(await screen.findByText("Starter")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE")).toBeInTheDocument();
    expect(screen.getByText("₦500.00")).toBeInTheDocument();
    expect(packagesApi.listPackages).toHaveBeenCalledWith(0, 100, "SCHOOL");
  });

  it("retires an active package", async () => {
    mockList([STARTER_PACKAGE]);
    vi.mocked(packagesApi.retirePackage).mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText("Starter");

    await user.click(screen.getByRole("button", { name: "Retire" }));

    expect(packagesApi.retirePackage).toHaveBeenCalledWith("pkg-1");
  });

  it("forces a branch limit of 1 when multi-branch is left unchecked and sends prices in minor units", async () => {
    mockList([]);
    vi.mocked(packagesApi.createPackage).mockResolvedValue(STARTER_PACKAGE);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);

    await user.click(screen.getByRole("button", { name: "Add package" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Starter");
    await user.type(within(dialog).getByLabelText("NGN"), "500.25");
    await user.type(within(dialog).getByLabelText("USD"), "4");
    await user.type(within(dialog).getByLabelText("Active student limit"), "50");

    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(packagesApi.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        audience: "SCHOOL",
        multiBranch: false,
        branchLimit: 1,
        prices: [
          { currency: "NGN", billingCycle: "MONTHLY", amountMinor: 50_025 },
          { currency: "USD", billingCycle: "MONTHLY", amountMinor: 400 },
        ],
        maxClasses: null,
        guardianAccess: false,
        interactiveQuestions: false,
        interactiveVideo: false,
        platformVideo: false,
      }),
    );
  });

  it("offers Student insights and Newsletters on a school package only", async () => {
    mockList([]);
    vi.mocked(packagesApi.createPackage).mockResolvedValue(STARTER_PACKAGE);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);

    await user.click(screen.getByRole("button", { name: "Add package" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Insights");
    await user.type(within(dialog).getByLabelText("NGN"), "500");
    await user.type(within(dialog).getByLabelText("Active student limit"), "50");
    await user.click(within(dialog).getByLabelText("Student insights"));
    await user.click(within(dialog).getByLabelText("Newsletters"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(packagesApi.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({ audience: "SCHOOL", studentInsights: true, newsletters: true }),
    );

    await user.click(screen.getByRole("tab", { name: "Tutor" }));
    await screen.findByText(/No tutor plans yet/);
    await user.click(screen.getByRole("button", { name: "Add tutor plan" }));
    const tutorDialog = await screen.findByRole("dialog");
    expect(within(tutorDialog).queryByLabelText("Student insights")).not.toBeInTheDocument();
  });

  it("offers AI remarks on a school package, sharing the AI generations limit", async () => {
    mockList([]);
    vi.mocked(packagesApi.createPackage).mockResolvedValue(STARTER_PACKAGE);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);

    await user.click(screen.getByRole("button", { name: "Add package" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Remarks");
    await user.type(within(dialog).getByLabelText("NGN"), "500");
    await user.type(within(dialog).getByLabelText("Active student limit"), "50");
    const limit = within(dialog).getByLabelText("AI generations per month");
    expect(limit).toBeDisabled();
    await user.click(within(dialog).getByLabelText("AI remarks"));
    expect(limit).toBeEnabled();
    await user.clear(limit);
    await user.type(limit, "30");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(packagesApi.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({ aiRemarks: true, aiLessonNotes: false, aiGenerationLimit: 30 }),
    );

    await user.click(screen.getByRole("tab", { name: "Tutor" }));
    await screen.findByText(/No tutor plans yet/);
    await user.click(screen.getByRole("button", { name: "Add tutor plan" }));
    const tutorDialog = await screen.findByRole("dialog");
    expect(within(tutorDialog).queryByLabelText("AI remarks")).not.toBeInTheDocument();
  });

  it("offers the AI Agent on both audiences, with its own message limit", async () => {
    mockList([]);
    vi.mocked(packagesApi.createPackage).mockResolvedValue(STARTER_PACKAGE);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);

    await user.click(screen.getByRole("button", { name: "Add package" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Agent");
    await user.type(within(dialog).getByLabelText("NGN"), "500");
    await user.type(within(dialog).getByLabelText("Active student limit"), "50");
    const limit = within(dialog).getByLabelText("AI Agent messages per month");
    expect(limit).toBeDisabled();
    await user.click(within(dialog).getByLabelText("AI Agent"));
    await user.type(limit, "200");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(packagesApi.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({ aiAgent: true, aiAgentMessageLimit: 200, aiGenerationLimit: 0 }),
    );

    await user.click(screen.getByRole("tab", { name: "Tutor" }));
    await screen.findByText(/No tutor plans yet/);
    await user.click(screen.getByRole("button", { name: "Add tutor plan" }));
    const tutorDialog = await screen.findByRole("dialog");
    expect(within(tutorDialog).getByLabelText("AI Agent")).toBeInTheDocument();
  });

  it("refuses to save a paid package with no price", async () => {
    mockList([]);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);

    await user.click(screen.getByRole("button", { name: "Add package" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Starter");
    await user.type(within(dialog).getByLabelText("Active student limit"), "50");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(
      await within(dialog).findByText("Enter a price in at least one currency."),
    ).toBeInTheDocument();
    expect(packagesApi.createPackage).not.toHaveBeenCalled();
  });

  it("shows tutor plans on their own tab, with the free plan badged", async () => {
    mockList([STARTER_PACKAGE]);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText("Starter");

    mockList([FREE_PLAN]);
    await user.click(screen.getByRole("tab", { name: "Tutor" }));

    // Both the plan's name and its price cell's badge read "Free".
    expect(await screen.findAllByText("Free")).toHaveLength(2);
    expect(packagesApi.listPackages).toHaveBeenLastCalledWith(0, 100, "CREATOR");
    expect(screen.getByRole("columnheader", { name: "Learners per class" })).toBeInTheDocument();
  });

  it("creates a free tutor plan with no prices and blank limits as unlimited", async () => {
    mockList([]);
    vi.mocked(packagesApi.createPackage).mockResolvedValue(FREE_PLAN);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);
    await user.click(screen.getByRole("tab", { name: "Tutor" }));
    await screen.findByText(/No tutor plans yet/);

    await user.click(screen.getByRole("button", { name: "Add tutor plan" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText("Active student limit")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Timetables")).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Name"), "Free");
    await user.click(within(dialog).getByLabelText("Free plan"));
    expect(within(dialog).queryByLabelText("NGN")).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Max classes"), "1");
    await user.click(within(dialog).getByLabelText("Guardian access"));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(packagesApi.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        audience: "CREATOR",
        free: true,
        prices: [],
        activeStudentLimit: null,
        maxClasses: 1,
        maxStudentsPerClass: null,
        timetable: false,
        guardianAccess: true,
        interactiveQuestions: false,
        interactiveVideo: false,
        platformVideo: false,
      }),
    );
  });

  it("gates the live-room limits behind Platform Video Conferencing on a tutor plan", async () => {
    mockList([]);
    vi.mocked(packagesApi.createPackage).mockResolvedValue(FREE_PLAN);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);
    await user.click(screen.getByRole("tab", { name: "Tutor" }));
    await user.click(await screen.findByRole("button", { name: "Add tutor plan" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByLabelText("Max session length (minutes)")).toBeDisabled();
    expect(within(dialog).getByLabelText("Max classes")).toBeEnabled();
    await user.click(within(dialog).getByLabelText("Platform Video Conferencing"));
    expect(within(dialog).getByLabelText("Max session length (minutes)")).toBeEnabled();

    await user.type(within(dialog).getByLabelText("Name"), "Pro");
    const monthly = within(dialog).getByRole("group", { name: "Monthly price" });
    await user.type(within(monthly).getByLabelText("NGN"), "5000");
    await user.type(within(dialog).getByLabelText("Max session length (minutes)"), "90");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(packagesApi.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({ audience: "CREATOR", platformVideo: true, maxSessionMinutes: 90 }),
    );
  });

  it("prices a tutor plan monthly and annually, and needs a price on its default cycle", async () => {
    mockList([]);
    vi.mocked(packagesApi.createPackage).mockResolvedValue(STARTER_PACKAGE);
    const user = userEvent.setup();

    render(<PackagesPage />);
    await screen.findByText(/No packages yet/);
    await user.click(screen.getByRole("tab", { name: "Tutor" }));
    await user.click(await screen.findByRole("button", { name: "Add tutor plan" }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText("Name"), "Pro");
    const annual = within(dialog).getByRole("group", { name: "Annual price" });
    await user.type(within(annual).getByLabelText("NGN"), "50000");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText(/Enter a monthly price, or change the default/),
    ).toBeInTheDocument();
    expect(packagesApi.createPackage).not.toHaveBeenCalled();

    const monthly = within(dialog).getByRole("group", { name: "Monthly price" });
    await user.type(within(monthly).getByLabelText("NGN"), "5000");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(packagesApi.createPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        audience: "CREATOR",
        billingCycle: "MONTHLY",
        prices: [
          { currency: "NGN", billingCycle: "MONTHLY", amountMinor: 500_000 },
          { currency: "NGN", billingCycle: "ANNUAL", amountMinor: 5_000_000 },
        ],
      }),
    );
  });
});
