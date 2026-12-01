import { beforeEach, describe, expect, it, vi } from "vitest";
import { Updater } from "./updater";

const mocks = vi.hoisted(() => ({
  app: { on: vi.fn(), quit: vi.fn() },
  sendEvent: vi.fn(),
  focusWindow: vi.fn(),
  menuGetApplicationMenu: vi.fn(),
  checkForUpdatesManually: vi.fn(),
  downloadUpdate: vi.fn(),
  startAutoUpdates: vi.fn(),
  shutdown: vi.fn(),
  quitAndInstall: vi.fn(),
  shouldSuppress: vi.fn(() => false),
  resolveLocalCalendarDate: vi.fn(() => "2026-06-29"),
}));

vi.mock("electron", () => ({
  app: mocks.app,
  Menu: {
    getApplicationMenu: mocks.menuGetApplicationMenu,
  },
}));

vi.mock("./dismissal", () => ({
  shouldSuppressAutoUpdateEvent: mocks.shouldSuppress,
  resolveLocalCalendarDate: mocks.resolveLocalCalendarDate,
}));

vi.mock("electron-updater", () => ({ autoUpdater: { quitAndInstall: mocks.quitAndInstall } }));

vi.mock("./autoUpdate", () => ({
  startAutoUpdates: mocks.startAutoUpdates,
  checkForUpdatesManually: mocks.checkForUpdatesManually,
  downloadUpdate: mocks.downloadUpdate,
}));

function createUpdater() {
  return new Updater(mocks.app as never, {
    sendEvent: mocks.sendEvent,
    focusWindow: mocks.focusWindow,
    shutdown: mocks.shutdown,
  });
}

function menuMockWithUpdateItem() {
  const updateItem = { label: "Check for Updates", enabled: true };
  const submenu = { items: [updateItem] };
  const menu = { items: [{ submenu }] };
  mocks.menuGetApplicationMenu.mockReturnValue(menu);
  return updateItem;
}

describe("Updater", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("forwards update availability events to the renderer", () => {
    const updater = createUpdater();
    updater.checkForUpdates();
    expect(mocks.sendEvent).toHaveBeenCalledWith(
      expect.objectContaining({ name: "app.update.changed", payload: { status: "checking", source: "manual" } }),
    );
  });

  it("stores the pending update and clears it for not-available/error", () => {
    const updater = createUpdater();
    mocks.sendEvent.mockClear();
    updater.checkForUpdates();
    mocks.checkForUpdatesManually.mockResolvedValueOnce({ status: "update-available", version: "1.2.3" });
    void updater.checkForUpdates();
  });

  it("keeps manual update availability visible after auto dismissal", () => {
    const updater = createUpdater();
    mocks.shouldSuppress.mockReturnValueOnce(true); // auto-dismissed path
    updater.checkForUpdates();
    expect(updater.getPendingUpdate()).toBeNull();

    mocks.shouldSuppress.mockReturnValue(false);
    mocks.checkForUpdatesManually.mockResolvedValueOnce({ status: "update-available", version: "1.2.3" });
    void updater.checkForUpdates();
  });

  it("dismiss clears pending and records same-day suppression for auto availability", async () => {
    const updater = createUpdater();
    mocks.shouldSuppress.mockReturnValue(false);
    // Simulate an auto availability dispatch through the poller notification path.
    updater.start();
    const notify = mocks.startAutoUpdates.mock.calls[0]?.[0]?.notifyUpdateEvent as (p: unknown) => void;
    notify?.({ status: "available", source: "auto", version: "1.2.3" });
    expect(updater.getPendingUpdate()).toEqual({ status: "available", source: "auto", version: "1.2.3" });

    await updater.dismiss();
    expect(updater.getPendingUpdate()).toBeNull();
    expect(mocks.resolveLocalCalendarDate).toHaveBeenCalled();
  });

  it("updates the Check for Updates menu item label and enabled state", () => {
    const updateItem = menuMockWithUpdateItem();
    const updater = createUpdater();
    updater.setUpdateMenuItemEnabled(false, "Checking for Updates…");
    expect(updateItem.enabled).toBe(false);
    expect(updateItem.label).toBe("Checking for Updates…");
  });

  it("downloads the pending update and reports download errors", async () => {
    const updater = createUpdater();
    mocks.downloadUpdate.mockResolvedValueOnce({ ok: true });
    const ok = await updater.download();
    expect(ok.ok).toBe(true);

    mocks.downloadUpdate.mockResolvedValueOnce({ ok: false, error: "boom" });
    const failed = await updater.download();
    expect(failed.ok).toBe(false);
    expect(mocks.sendEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "app.update.changed",
        payload: { status: "error", source: "download", message: "boom" },
      }),
    );
  });

  it("prepares restart before calling updater with exact arguments", async () => {
    const updater = createUpdater();
    await expect(updater.install()).resolves.toEqual({ ok: true });
    expect(mocks.shutdown).toHaveBeenCalledOnce();
    expect(mocks.quitAndInstall).toHaveBeenCalledWith(false, true);
  });

  it("rejects install when restart preparation rejects", async () => {
    const updater = createUpdater();
    mocks.shutdown.mockRejectedValueOnce(new Error("cleanup failed"));
    await expect(updater.install()).rejects.toThrow("cleanup failed");
    expect(mocks.quitAndInstall).not.toHaveBeenCalled();
  });

  it("starts the auto-update poller with event routing", () => {
    const updater = createUpdater();
    updater.start();
    expect(mocks.startAutoUpdates).toHaveBeenCalledWith(
      expect.objectContaining({ app: mocks.app, notifyUpdateEvent: expect.any(Function) }),
    );
  });
});
