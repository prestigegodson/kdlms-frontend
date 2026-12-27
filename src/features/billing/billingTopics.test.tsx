import { describe, expect, it } from "vitest";
import { nodeToText } from "@/features/agent/nodeToText";
import { billingAccess, billingTopics } from "@/features/billing/billingTopics";

function text(role: "SCHOOL_ADMIN" | "BRANCH_ADMIN", id: string) {
  return nodeToText(
    billingTopics(billingAccess(role, true)).find((topic) => topic.id === id)?.body,
  );
}

describe("billing topics as text", () => {
  it("numbers the steps and quotes on-screen names", () => {
    expect(text("SCHOOL_ADMIN", "settings").split("\n")).toEqual([
      "Everything here is printed on every bill.",
      '1. Open the "Settings" tab.',
      '2. Enter the "Currency" code, e.g. NGN.',
      expect.stringMatching(/^3\. Tap "Add bank account"/),
      expect.stringMatching(/^4\. Under "Instructions"/),
      '5. Tap "Save settings".',
    ]);
  });

  it("keeps nested lists and drops steps the role can't do", () => {
    expect(text("SCHOOL_ADMIN", "bills")).toContain('\n- "Total": this term\'s bill\n');
    expect(text("SCHOOL_ADMIN", "fees")).toContain('1. Tap "Add fee".');
    expect(text("BRANCH_ADMIN", "fees")).toContain("Only the school admin can add or change fees");
    expect(text("BRANCH_ADMIN", "fees")).not.toContain("Add fee");
  });
});
