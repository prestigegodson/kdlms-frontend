import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import type { Page } from "@/api/types";
import * as whiteboardsApi from "@/api/whiteboards";
import type { Whiteboard } from "@/api/whiteboards";
import { WhiteboardsCard } from "./WhiteboardsCard";
import { WhiteboardsModal } from "./WhiteboardsModal";

vi.mock("@/api/whiteboards", async () => ({
  ...(await vi.importActual<typeof import("@/api/whiteboards")>("@/api/whiteboards")),
  listWhiteboards: vi.fn(),
  shareWhiteboard: vi.fn(),
  unshareWhiteboard: vi.fn(),
  updateWhiteboard: vi.fn(),
  deleteWhiteboard: vi.fn(),
}));

const api = vi.mocked(whiteboardsApi);
const board = (patch: Partial<Whiteboard> = {}): Whiteboard => ({
  id: "w1",
  classId: "c1",
  title: "Fractions",
  pageCount: 2,
  createdAt: "2026-10-05T08:00:00Z",
  updatedAt: "2026-10-05T08:00:00Z",
  ...patch,
});
const pageOf = <T,>(content: T[], number = 0, totalPages = 1): Page<T> => ({
  content,
  number,
  totalPages,
  totalElements: content.length + number * 20,
  size: 20,
});

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

const choose = async (action: string) => {
  await userEvent.click(await screen.findByRole("button", { name: "Actions for Fractions" }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
};

describe("WhiteboardsCard", () => {
  it("shares, renames and deletes a board", async () => {
    api.listWhiteboards.mockResolvedValue(pageOf([board()]));
    render(<WhiteboardsCard classId="c1" writable />);
    expect(await screen.findByText("Only you")).toBeInTheDocument();
    expect(screen.getByText(/2 pages/)).toBeInTheDocument();

    api.listWhiteboards.mockResolvedValue(pageOf([board({ sharedAt: "2026-10-05T09:00:00Z" })]));
    await choose("Share with class");
    expect(api.shareWhiteboard).toHaveBeenCalledWith("c1", "w1");
    expect(await screen.findByText("Shared")).toBeInTheDocument();
    await choose("Stop sharing");
    expect(api.unshareWhiteboard).toHaveBeenCalledWith("c1", "w1");

    await choose("Rename");
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Halves");
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(api.updateWhiteboard).toHaveBeenCalledWith("c1", "w1", { title: "Halves" });

    await choose("Delete");
    expect(api.deleteWhiteboard).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete whiteboard" }));
    expect(api.deleteWhiteboard).toHaveBeenCalledWith("c1", "w1");
  });

  it("only opens boards of a read-only class", async () => {
    api.listWhiteboards.mockResolvedValue(pageOf([board()]));
    render(<WhiteboardsCard classId="c1" writable={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Actions for Fractions" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Open PDF"]);
  });

  it("goes back a page when the last board on it is gone", async () => {
    api.listWhiteboards.mockImplementation(async (_, page) =>
      page === 0 ? pageOf([board()], 0, 2) : pageOf<Whiteboard>([], page, 1),
    );
    render(<WhiteboardsCard classId="c1" writable />);
    await userEvent.click(await screen.findByRole("button", { name: /next/i }));
    await vi.waitFor(() =>
      expect(api.listWhiteboards.mock.calls.map(([, page]) => page)).toEqual([0, 1, 0]),
    );
    expect(screen.getByText("Fractions")).toBeInTheDocument();
  });
});

describe("WhiteboardsModal", () => {
  const { createdAt, id, pageCount, title } = board();
  const mine = { createdAt, id, pageCount, title };
  const show = (getPdfUrl: () => Promise<whiteboardsApi.FileUrl>) =>
    render(
      <WhiteboardsModal
        title="Whiteboards · Algebra"
        source={{ load: async () => pageOf([mine]), getPdfUrl }}
        onClose={vi.fn()}
      />,
    );
  const fakeTab = () => {
    const tab = { opener: window, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as never);
    return tab;
  };

  it("opens the tab on the click, and points it at the PDF", async () => {
    const tab = fakeTab();
    let answer: (url: whiteboardsApi.FileUrl) => void = () => undefined;
    show(() => new Promise((resolve) => (answer = resolve)));
    await userEvent.click(await screen.findByRole("button", { name: "Open Fractions" }));
    expect(window.open).toHaveBeenCalledTimes(1);
    answer({ url: "https://bucket.test/board.pdf", expiresAt: "x" });
    await vi.waitFor(() => expect(tab.location.href).toBe("https://bucket.test/board.pdf"));
    expect(tab.opener).toBeNull();
  });

  it("closes the tab and says so when the board is no longer shared", async () => {
    const tab = fakeTab();
    show(() => Promise.reject(new ApiError(404, "Whiteboard not found")));
    await userEvent.click(await screen.findByRole("button", { name: "Open Fractions" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("Whiteboard not found")).toBeInTheDocument();
    expect(tab.close).toHaveBeenCalled();
  });
});
