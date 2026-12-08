import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { toastStore } from "@renderer/toast/toastStore";
import type { ConnectionStatus } from "@shared/contracts/generated/daemon";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DaemonSettingsView } from "./DaemonSettingsView";

const mocked = vi.hoisted(() => ({
  closeTerminalTabsForDaemonRestart: vi.fn(),
  getDaemonInfo: vi.fn(),
  getDaemonQuitOnExit: vi.fn(),
  readDaemonLog: vi.fn(),
  restartDaemon: vi.fn(),
  setDaemonQuitOnExit: vi.fn(),
  relayStatus: vi.fn(),
  setRemoteAccess: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "app.relayStatus": mocked.relayStatus,
    "app.setRemoteAccess": mocked.setRemoteAccess,
  })),
);

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("./daemonSettings/closeTerminalTabsForDaemonRestart", () => ({
  closeTerminalTabsForDaemonRestart: mocked.closeTerminalTabsForDaemonRestart,
}));

vi.mock("@renderer/transport/host/bridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/transport/host/bridge")>();
  return {
    ...actual,
    getDesktopHostBridge: () => ({
      daemon: {
        getInfo: mocked.getDaemonInfo,
        getStopOnQuit: mocked.getDaemonQuitOnExit,
        readLog: mocked.readDaemonLog,
        restart: mocked.restartDaemon,
        setStopOnQuit: mocked.setDaemonQuitOnExit,
      },
    }),
  };
});

describe("DaemonSettingsView", () => {
  beforeEach(() => {
    mocked.closeTerminalTabsForDaemonRestart.mockReset();
    mocked.getDaemonInfo.mockReset();
    mocked.getDaemonQuitOnExit.mockReset();
    mocked.readDaemonLog.mockReset();
    mocked.restartDaemon.mockReset();
    mocked.setDaemonQuitOnExit.mockReset();

    mocked.closeTerminalTabsForDaemonRestart.mockResolvedValue([]);
    mocked.getDaemonQuitOnExit.mockResolvedValue(false);
    mocked.readDaemonLog.mockResolvedValue({ ok: true, content: "" });
    mocked.restartDaemon.mockResolvedValue({
      success: true,
      daemonInfo: { daemonId: "daemon-123", version: "0.2.0", wsUrl: "ws://127.0.0.1:4242/ws" },
    });
    mocked.setDaemonQuitOnExit.mockResolvedValue({ ok: true });
    mocked.relayStatus.mockReset();
    mocked.setRemoteAccess.mockReset();
    mocked.relayStatus.mockResolvedValue(relayStatus({ remoteAccess: false, state: "off" }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads and renders daemon connection details", async () => {
    mocked.getDaemonInfo.mockResolvedValue({
      version: "0.2.0",
      daemonId: "daemon-123",
      wsUrl: "ws://127.0.0.1:4242/ws",
    });

    renderWithQueryClient(<DaemonSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("0.2.0")).toBeTruthy();
    });

    expect(screen.getByText("settings.daemon.status.running")).toBeTruthy();
    expect(screen.getByText("daemon-123")).toBeTruthy();
    expect(screen.getByText("ws://127.0.0.1:4242/ws")).toBeTruthy();
  });

  it("shows an error state when daemon info cannot be loaded", async () => {
    mocked.getDaemonInfo.mockRejectedValue(new Error("daemon unavailable"));

    renderWithQueryClient(<DaemonSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("settings.daemon.loadError")).toBeTruthy();
    });

    expect(screen.getByText("settings.daemon.status.unavailable")).toBeTruthy();
  });

  it("refreshes daemon details on demand", async () => {
    mocked.getDaemonInfo
      .mockResolvedValueOnce({ version: "0.1.0", daemonId: "daemon-1", wsUrl: "ws://old/ws" })
      .mockResolvedValueOnce({ version: "0.2.0", daemonId: "daemon-2", wsUrl: "ws://new/ws" });

    renderWithQueryClient(<DaemonSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("0.1.0")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "settings.daemon.actions.refresh" }));

    await waitFor(() => {
      expect(screen.getByText("0.2.0")).toBeTruthy();
    });
    expect(screen.getByText("daemon-2")).toBeTruthy();
  });

  it("hides the relay status while remote access is not offered", async () => {
    mocked.getDaemonInfo.mockResolvedValue({
      version: "0.2.0",
      daemonId: "daemon-123",
      wsUrl: "ws://127.0.0.1:4242/ws",
      relay: {
        connected: false,
        connectedAt: "2024-01-02T03:04:05.000Z",
        enabled: true,
        lastError: "relay unavailable",
        url: "wss://relay.example/ws",
      },
    });

    renderWithQueryClient(<DaemonSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("0.2.0")).toBeTruthy();
    });
    expect(screen.queryByText("wss://relay.example/ws")).toBeNull();
    expect(screen.queryByText("relay unavailable")).toBeNull();
  });

  it("shows restart success feedback after confirming a restart", async () => {
    mocked.getDaemonInfo.mockResolvedValue({
      version: "0.2.0",
      daemonId: "daemon-123",
      wsUrl: "ws://127.0.0.1:4242/ws",
    });
    mocked.restartDaemon.mockResolvedValue({
      success: true,
      daemonInfo: { daemonId: "daemon-456", version: "0.3.0", wsUrl: "ws://127.0.0.1:4343/ws" },
    });

    renderWithQueryClient(<DaemonSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("0.2.0")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "settings.daemon.restart.action" }));

    const confirmDialog = await screen.findByRole("dialog", { name: "settings.daemon.restart.confirmTitle" });
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "settings.daemon.restart.action" }));

    await waitFor(() => {
      expect(mocked.restartDaemon).toHaveBeenCalledTimes(1);
    });

    expect(mocked.closeTerminalTabsForDaemonRestart).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(toastStore.getState().queue).toMatchObject([
        { severity: "success", message: "settings.daemon.restart.success" },
      ]);
    });
    expect(screen.getByText("0.3.0")).toBeTruthy();
    expect(screen.getByText("daemon-456")).toBeTruthy();
  });

  it("loads the daemon log and renders its formatted entry", async () => {
    mocked.getDaemonInfo.mockResolvedValue({
      version: "0.2.0",
      daemonId: "daemon-123",
      wsUrl: "ws://127.0.0.1:4242/ws",
    });
    mocked.readDaemonLog.mockResolvedValue({
      ok: true,
      content: '{"time":"2026-01-01T00:00:00.000Z","level":"error","message":"daemon failed"}',
    });

    renderWithQueryClient(<DaemonSettingsView />);
    fireEvent.click(await screen.findByRole("button", { name: "settings.daemon.log.action" }));

    expect(await screen.findByText("daemon failed")).toBeTruthy();
    expect(screen.getByText("ERROR")).toBeTruthy();
    expect(mocked.readDaemonLog).toHaveBeenCalledWith();
  });

  it("shows a daemon log error when reading logs fails", async () => {
    mocked.getDaemonInfo.mockResolvedValue({
      version: "0.2.0",
      daemonId: "daemon-123",
      wsUrl: "ws://127.0.0.1:4242/ws",
    });
    mocked.readDaemonLog.mockResolvedValue({ ok: false, error: "log unavailable" });

    renderWithQueryClient(<DaemonSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("0.2.0")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "settings.daemon.log.action" }));

    await waitFor(() => {
      expect(screen.getByText("log unavailable")).toBeTruthy();
    });
  });

  it("rolls back quit-on-exit when saving the toggle fails", async () => {
    mocked.getDaemonInfo.mockResolvedValue({
      version: "0.2.0",
      daemonId: "daemon-123",
      wsUrl: "ws://127.0.0.1:4242/ws",
    });
    mocked.getDaemonQuitOnExit.mockResolvedValue(true);
    mocked.setDaemonQuitOnExit.mockRejectedValue(new Error("save failed"));

    renderWithQueryClient(<DaemonSettingsView />);

    const toggle = await screen.findByRole("switch", { name: "settings.daemon.quitOnExit.label" });
    await waitFor(() => {
      expect((toggle as HTMLInputElement).checked).toBe(true);
    });

    fireEvent.click(toggle);

    expect(mocked.setDaemonQuitOnExit).toHaveBeenCalledWith(false);
    await waitFor(() => {
      expect((toggle as HTMLInputElement).checked).toBe(true);
    });
  });

  it("turns remote access on from the relay section", async () => {
    mocked.getDaemonInfo.mockResolvedValue({ version: "0.2.0", daemonId: "daemon-123", wsUrl: "ws://x/ws" });
    const turnedOn = relayStatus({ remoteAccess: true, state: "connecting" });
    mocked.setRemoteAccess.mockImplementation(async () => {
      mocked.relayStatus.mockResolvedValue(turnedOn);
      return turnedOn;
    });

    renderWithQueryClient(<DaemonSettingsView />);

    const toggle = await screen.findByRole("switch", { name: "settings.daemon.relay.rows.remoteAccess" });
    expect(screen.getByText("settings.daemon.relay.status.off")).toBeTruthy();
    fireEvent.click(toggle);

    await waitFor(() => expect(mocked.setRemoteAccess).toHaveBeenCalledWith({ enabled: true }));
    expect(await screen.findByText("settings.daemon.relay.status.connecting")).toBeTruthy();
  });

  it("tells a relay that cannot connect apart from one that is off", async () => {
    mocked.getDaemonInfo.mockResolvedValue({ version: "0.2.0", daemonId: "daemon-123", wsUrl: "ws://x/ws" });
    mocked.relayStatus.mockResolvedValue(
      relayStatus({ remoteAccess: true, state: "connecting", lastError: "dial failed: refused" }),
    );

    renderWithQueryClient(<DaemonSettingsView />);

    expect(await screen.findByText("settings.daemon.relay.status.cannotConnect")).toBeTruthy();
    expect(screen.getByText("dial failed: refused")).toBeTruthy();
  });
});

function relayStatus(overrides: Partial<ConnectionStatus>): ConnectionStatus {
  return {
    enabled: true,
    url: "https://relay.yishan.io",
    remoteAccess: false,
    state: "off",
    connected: false,
    ...overrides,
  };
}
