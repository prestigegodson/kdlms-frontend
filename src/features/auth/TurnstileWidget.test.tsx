import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "@/api/auth";
import { TurnstileWidget } from "@/features/auth/TurnstileWidget";
import { useThemeStore } from "@/stores/themeStore";

vi.mock("@/api/auth");

describe("TurnstileWidget", () => {
  const renderWidget = vi.fn();
  const remove = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    renderWidget.mockReturnValueOnce("first").mockReturnValueOnce("second");
    window.turnstile = { render: renderWidget, remove };
    vi.mocked(authApi.getAuthConfig).mockResolvedValue({
      googleClientId: null,
      captchaSiteKey: "site-key",
    });
  });

  afterEach(() => {
    delete window.turnstile;
    useThemeStore.setState({ resolved: "light" });
  });

  it("matches the app's theme, and replaces the widget when it changes", async () => {
    useThemeStore.setState({ resolved: "dark" });

    render(<TurnstileWidget onToken={vi.fn()} onAvailable={vi.fn()} />);

    await waitFor(() => expect(renderWidget).toHaveBeenCalledTimes(1));
    expect(renderWidget.mock.calls[0][1]).toMatchObject({ sitekey: "site-key", theme: "dark" });

    act(() => useThemeStore.setState({ resolved: "light" }));
    await waitFor(() => expect(renderWidget).toHaveBeenCalledTimes(2));
    expect(remove).toHaveBeenCalledWith("first");
    expect(renderWidget.mock.calls[1][1]).toMatchObject({ theme: "light" });
  });
});
