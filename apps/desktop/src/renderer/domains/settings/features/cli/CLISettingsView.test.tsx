import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLISettingsView } from "./CLISettingsView";

const mocked = { listStatuses: vi.fn(), install: vi.fn(), uninstall: vi.fn() };

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "cliTools.listStatuses": mocked.listStatuses,
    "cliTools.install": mocked.install,
    "cliTools.uninstall": mocked.uninstall,
  })),
);

vi.mock("./AgentCLISettingsCard", () => ({ AgentCLISettingsCard: () => null }));
vi.mock("./PiCliInstallCard", () => ({ PiCliInstallCard: () => null }));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

function tool(toolId: string, installed: boolean) {
  return { toolId, category: "tool", label: toolId, installed, managedInstall: true, resolvedPath: `/bin/${toolId}` };
}

describe("CLISettingsView", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocked.listStatuses.mockResolvedValue([tool("yishan", false), tool("github", false)]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.resetAllMocks();
  });

  it("shows the new status after an install and an uninstall", async () => {
    mocked.install.mockResolvedValue({ status: tool("yishan", true) });
    mocked.uninstall.mockResolvedValue({ status: tool("yishan", false) });
    renderWithQueryClient(<CLISettingsView />);

    fireEvent.click(await screen.findByText("settings.daemon.cli.install.action"));
    expect(await screen.findByText("/bin/yishan")).toBeTruthy();
    expect(mocked.install).toHaveBeenCalledWith({ toolId: "yishan" });

    fireEvent.click(screen.getByText("settings.daemon.cli.uninstall.action"));
    expect(await screen.findByText("settings.daemon.cli.status.notInstalled")).toBeTruthy();
  });

  it("shows why an install failed", async () => {
    mocked.install.mockRejectedValue(new Error("npm failed"));
    renderWithQueryClient(<CLISettingsView />);

    fireEvent.click(await screen.findByText("settings.daemon.cli.install.action"));
    expect(await screen.findByText("npm failed")).toBeTruthy();
  });

  it("rechecks with a forced refresh and replaces the statuses", async () => {
    renderWithQueryClient(<CLISettingsView />);
    await screen.findByText("settings.daemon.cli.install.action");
    mocked.listStatuses.mockResolvedValue([tool("yishan", true)]);

    fireEvent.click(screen.getByText("settings.cli.actions.recheckAll"));

    expect(await screen.findByText("/bin/yishan", undefined, { timeout: 2_000 })).toBeTruthy();
    expect(mocked.listStatuses).toHaveBeenLastCalledWith({ refresh: true });
  });

  it("reports a failed load and recovers on recheck", async () => {
    mocked.listStatuses.mockRejectedValueOnce(new Error("down"));
    renderWithQueryClient(<CLISettingsView />);
    expect((await screen.findAllByText("settings.cli.loadError")).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("settings.cli.actions.recheckAll"));

    await waitFor(() => expect(screen.queryByText("settings.cli.loadError")).toBeNull());
    expect(await screen.findByText("settings.daemon.cli.install.action", undefined, { timeout: 2_000 })).toBeTruthy();
    expect(screen.queryByText("settings.cli.loadError")).toBeNull();
  });
});
