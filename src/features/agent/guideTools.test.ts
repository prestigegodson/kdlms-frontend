import { matchRoutes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/api/types";
import { agentGuides, agentScreens } from "@/features/agent/guides";
import { guideTools } from "@/features/agent/guideTools";
import { TUTOR_GUIDES } from "@/features/agent/tutorGuides";
import { SCHOOL_TOURS } from "@/features/onboarding/tours/school";
import { routes } from "@/routes";

const SOURCES = import.meta.glob<string>(
  ["/src/components/**/*.tsx", "/src/features/**/*.tsx", "/src/layouts/*.tsx"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

const BILLING = { label: "Fees & Bills", href: "/school/billing" };
const PUPILS = { label: "Pupils", href: "/school/students" };
const TUTOR_NAV = TUTOR_GUIDES.map(({ title, href }) => ({ label: title, href }));

const openPath = vi.fn(() => Promise.resolve());
const highlight = vi.fn(() => Promise.resolve(true));
const startTour = vi.fn();

function setUp(role: Role, nav: { label: string; href: string }[], tours = SCHOOL_TOURS) {
  const allowed = tours.filter(
    (tour) => tour.roles.includes(role) && nav.some((item) => item.href === tour.navHref),
  );
  const guides = agentGuides(nav, role, allowed, false);
  const screens = agentScreens(nav, role);
  const tools = guideTools({ screens, guides, tours: allowed, openPath, highlight, startTour });
  const run = async (name: string, args: Record<string, unknown>) =>
    tools.find((tool) => tool.name === name)?.run(args);
  return { guides, screens, tools, run, names: tools.map((tool) => tool.name) };
}

describe("guide tools", () => {
  beforeEach(() => vi.clearAllMocks());

  it("explains a discount, opens Bills and highlights Edit bill for a school admin", async () => {
    const { run, tools } = setUp("SCHOOL_ADMIN", [BILLING, PUPILS]);
    expect(JSON.stringify(tools[0].parameters)).toMatch(/billing\.bills: [^\n]*discount/);
    const guide = await run("read_guide", { guide: "billing.bills" });
    expect(guide).toContain("Screen: Fees & Bills: Bills");
    expect(guide).toContain('tap "Edit bill"');
    await run("open_screen", { screen: "Fees & Bills: Bills" });
    expect(openPath).toHaveBeenCalledWith("/school/billing?tab=bills");
    expect(await run("highlight", { target: "billing-edit-bill" })).toBe("Highlighted.");
  });

  it("gives a branch admin no school-admin-only billing guide, tab or steps", async () => {
    const { run, screens, guides } = setUp("BRANCH_ADMIN", [BILLING]);
    expect(guides.map((guide) => guide.id)).not.toContain("billing.settings");
    expect(screens.map((screen) => screen.name)).not.toContain("Fees & Bills: Settings");
    expect(await run("read_guide", { guide: "billing.settings" })).toMatch(/^Error/);
    expect(await run("read_guide", { guide: "billing.fees" })).not.toContain("Add fee");
    expect(await run("highlight", { target: "billing-add-fee" })).toMatch(/^Error/);
  });

  it("gives a teacher without billing nothing about billing", () => {
    const { screens, guides } = setUp("TEACHER", [PUPILS]);
    expect(screens).toEqual([{ name: "Pupils", path: "/school/students" }]);
    expect(guides.map((guide) => guide.id)).toEqual(["school.students"]);
  });

  it("offers a tutor only guides for pages in their plan, and no walkthroughs", () => {
    const { guides, names } = setUp("CREATOR", [{ label: "Classes", href: "/tutor/classes" }], []);
    expect(guides.map((guide) => guide.id)).toEqual(["tutor.classes"]);
    expect(names).toEqual(["read_guide", "open_screen", "highlight"]);
  });

  it("refuses anything that isn't on its lists", async () => {
    const { run } = setUp("SCHOOL_ADMIN", [PUPILS]);
    for (const screen of ["/admin/schools", "https://evil.example", "Fees & Bills", undefined]) {
      expect(await run("open_screen", { screen })).toMatch(/^Error/);
    }
    expect(await run("highlight", { target: '"],body,[x="' })).toMatch(/^Error/);
    expect(await run("start_walkthrough", { walkthrough: "school.billing" })).toMatch(/^Error/);
    expect(openPath).not.toHaveBeenCalled();
    expect(highlight).not.toHaveBeenCalled();
    expect(startTour).not.toHaveBeenCalled();
  });

  it("says so when a target isn't on screen", async () => {
    highlight.mockResolvedValueOnce(false);
    const { run } = setUp("SCHOOL_ADMIN", [BILLING]);
    expect(await run("highlight", { target: "billing-publish" })).toMatch(/choose something first/);
  });

  it.each<[Role, { label: string; href: string }[]]>([
    ["SCHOOL_ADMIN", SCHOOL_TOURS.map((tour) => ({ label: tour.title, href: tour.navHref! }))],
    ["CREATOR", TUTOR_NAV],
  ])("has a real page, screen and target for every %s guide", (role, nav) => {
    const { guides, screens, tools } = setUp(role, nav);
    const source = Object.values(SOURCES).join("\n");
    for (const { path } of screens) {
      expect(matchRoutes(routes, path)?.pop()?.route.path, path).not.toBe("*");
    }
    for (const guide of guides) {
      expect(
        screens.some((screen) => screen.path === guide.path),
        guide.id,
      ).toBe(true);
      expect(guide.text.length, guide.id).toBeGreaterThan(50);
      for (const target of guide.targets) {
        expect(source, target).toContain(`data-tour="${target}"`);
      }
    }
    // Leaves most of the backend's 60,000 characters for the chat, and fits its 4,000 per description.
    expect(JSON.stringify(tools).length).toBeLessThan(15_000);
    for (const tool of tools) {
      expect(tool.description.length).toBeLessThan(4_000);
    }
  });
});
