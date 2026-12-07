// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceSettingsView } from "./WorkspaceSettingsView";

const mocked = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(async ({ value }: { value: unknown }) => ({ found: true, value })),
}));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "preferences.get": mocked.get, "preferences.set": mocked.set });
});

afterEach(cleanup);

describe("WorkspaceSettingsView", () => {
  it("shows the stored default context and stores a change", async () => {
    sessionStore.setState({ currentUser: { id: "user-1", email: "user@example.com", name: null, avatarUrl: null } });
    mocked.get.mockResolvedValue({ found: false });
    renderWithQueryClient(<WorkspaceSettingsView />);
    const toggle = screen.getByRole("switch", { name: "settings.workspace.defaultContext.label" }) as HTMLInputElement;
    expect(toggle.disabled).toBe(true);
    expect(await screen.findByText("settings.workspace.defaultContext.status.enabled")).toBeTruthy();

    fireEvent.click(toggle);

    expect(await screen.findByText("settings.workspace.defaultContext.status.disabled")).toBeTruthy();
    await waitFor(() =>
      expect(mocked.set).toHaveBeenCalledWith({
        scope: "user",
        key: "workspace.settings",
        value: { isDefaultContextEnabled: false, prefixMode: "none", customPrefix: "", isAutoFixEnabled: true },
      }),
    );
  });

  it("turns off fixing failed checks by itself", async () => {
    mocked.set.mockClear();
    mocked.get.mockResolvedValue({ found: false });
    renderWithQueryClient(<WorkspaceSettingsView />);
    const toggle = screen.getByRole("switch", { name: "settings.workspace.autoFix.label" }) as HTMLInputElement;
    await waitFor(() => expect(toggle.disabled).toBe(false));
    expect(toggle.checked).toBe(true);

    fireEvent.click(toggle);

    await waitFor(() =>
      expect(mocked.set).toHaveBeenCalledWith(
        expect.objectContaining({ value: expect.objectContaining({ isAutoFixEnabled: false }) }),
      ),
    );
  });
});
