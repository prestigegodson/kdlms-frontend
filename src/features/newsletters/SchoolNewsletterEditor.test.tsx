import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/api/newsletters";
import { resetFeatureStore, useFeatureStore } from "@/stores/featureStore";
import { useSchoolBrandingStore } from "@/stores/schoolBrandingStore";
import { useAuthStore } from "@/stores/authStore";
import { SchoolNewslettersGate } from "./components/SchoolNewslettersGate";
import { audiencePreview, newsletter } from "./fixtures";
import { NewsletterEditorPage } from "./NewsletterEditorPage";
import { DEFAULT_AUDIENCE } from "./newsletterContent";

vi.mock("@/api/newsletters");

// jsdom has no layout, which ProseMirror's caret handling asks for - see RichTextField.test.tsx.
beforeAll(() => {
  document.elementFromPoint = () => null;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});

function draft(overrides: Partial<api.NewsletterView> = {}) {
  return newsletter({
    bodyFormat: "RICH_TEXT",
    htmlBody: "<p>Hello {{name}}</p>",
    audience: DEFAULT_AUDIENCE.school,
    ...overrides,
  });
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/school/newsletters/new" element={<NewsletterEditorPage scope="school" />} />
        <Route
          path="/school/newsletters/:newsletterId"
          element={<NewsletterEditorPage scope="school" />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("NewsletterEditorPage for a school", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSchoolBrandingStore.setState({ schoolName: "Greenwood", status: "loaded" });
    vi.mocked(api.previewAudience).mockResolvedValue(
      audiencePreview({ total: 12, schoolGroups: { GUARDIANS: 15 }, withoutEmail: 3 }),
    );
  });

  it("offers only the school's own groups, with a live count", async () => {
    renderAt("/school/newsletters/new");

    expect(screen.getByRole("switch", { name: "Guardians" })).toBeChecked();
    expect(screen.queryByLabelText("Other email addresses")).not.toBeInTheDocument();
    expect(await screen.findByText("12 recipients", undefined, { timeout: 2000 })).toBeVisible();
    expect(screen.getByText(/Guardians: 15 · 3 with no email, left out/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("switch", { name: "Teachers" }));
    await waitFor(
      () =>
        expect(api.previewAudience).toHaveBeenLastCalledWith(
          "school",
          expect.objectContaining({ schoolGroups: ["GUARDIANS", "TEACHERS"] }),
        ),
      { timeout: 2000 },
    );
  });

  it("previews formatted text under the school's name", async () => {
    vi.mocked(api.getNewsletter).mockResolvedValue(draft());
    renderAt("/school/newsletters/n1");

    await waitFor(() =>
      expect(screen.getByTitle("Newsletter preview")).toHaveAttribute(
        "srcdoc",
        expect.stringMatching(/Greenwood<\/div><p>Hello Ada Obi<\/p>/),
      ),
    );
    expect(await screen.findByRole("button", { name: "Link" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Insert maths" })).not.toBeInTheDocument();
  });

  it("asks before switching a written newsletter, and keeps only supported formatting", async () => {
    vi.mocked(api.getNewsletter).mockResolvedValue(
      draft({
        bodyFormat: "HTML",
        htmlBody:
          '<html><head><style>p{color:red}</style></head><body><p style="color:red">Hi ' +
          '<a href="https://x.example">there</a><img src="https://x.example/a.png"></p></body></html>',
      }),
    );
    vi.mocked(api.updateNewsletter).mockResolvedValue(draft());
    renderAt("/school/newsletters/n1");

    await userEvent.click(await screen.findByRole("tab", { name: "Write" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/images from the HTML are lost/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Switch" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(api.updateNewsletter).toHaveBeenCalled());
    const saved = vi.mocked(api.updateNewsletter).mock.calls[0][2];
    expect(saved.bodyFormat).toBe("RICH_TEXT");
    expect(saved.htmlBody).toContain('href="https://x.example"');
    expect(saved.htmlBody).not.toMatch(/style|<img|color/);
  });

  it("adds a link, completing the address and refusing an unsafe one", async () => {
    vi.mocked(api.getNewsletter).mockResolvedValue(draft({ htmlBody: "<p></p>" }));
    vi.mocked(api.updateNewsletter).mockResolvedValue(draft());
    renderAt("/school/newsletters/n1");

    await userEvent.click(await screen.findByRole("button", { name: "Link" }));
    const dialog = screen.getByRole("dialog");
    const address = within(dialog).getByLabelText("Web or email address");
    fireEvent.change(address, { target: { value: "javascript:alert(1)" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Add link" }));
    expect(within(dialog).getByText("Enter a web address or an email address.")).toBeVisible();

    fireEvent.change(address, { target: { value: "greenwood.example/calendar" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Add link" }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(api.updateNewsletter).toHaveBeenCalled());
    expect(vi.mocked(api.updateNewsletter).mock.calls[0][2].htmlBody).toContain(
      'href="https://greenwood.example/calendar"',
    );
  });

  it("sends a test only to the signed-in admin", async () => {
    useAuthStore.setState({
      user: { role: "SCHOOL_ADMIN", email: "head@greenwood.example" } as never,
    });
    vi.mocked(api.getNewsletter).mockResolvedValue(draft());
    renderAt("/school/newsletters/n1");

    await userEvent.click(await screen.findByRole("button", { name: "Send test" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("head@greenwood.example")).toBeInTheDocument();
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Send test" }));

    await waitFor(() =>
      expect(api.sendTestNewsletter).toHaveBeenCalledWith("school", "n1", [
        "head@greenwood.example",
      ]),
    );
  });
});

describe("SchoolNewslettersGate", () => {
  it("shows an upgrade notice when the plan has no newsletters", () => {
    resetFeatureStore();
    useAuthStore.setState({ user: { role: "SCHOOL_ADMIN" } as never });
    useFeatureStore.setState({ newsletters: false, status: "loaded" });
    render(
      <MemoryRouter>
        <SchoolNewslettersGate>
          <p>newsletters</p>
        </SchoolNewslettersGate>
      </MemoryRouter>,
    );

    expect(screen.getByText("Newsletters aren't in your plan")).toBeInTheDocument();
    expect(screen.queryByText("newsletters")).not.toBeInTheDocument();
  });
});
