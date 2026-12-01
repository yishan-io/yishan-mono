import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => void>(),
  calls: [] as string[],
  app: {
    on: vi.fn(),
    quit: vi.fn(),
    exit: vi.fn(),
    setName: vi.fn(),
    whenReady: vi.fn(async () => undefined),
    requestSingleInstanceLock: vi.fn(() => true),
  },
  showErrorBox: vi.fn(),
  daemon: { ensureStarted: vi.fn(), stop: vi.fn() },
  window: { show: vi.fn(), focus: vi.fn(), send: vi.fn(), showMessageBox: vi.fn(), webContentsId: 1 },
  readStopDaemonOnQuit: vi.fn(),
  pruneBrowserHistory: vi.fn(),
  isDevMode: vi.fn(() => false),
}));

vi.mock("electron", () => ({
  app: mocks.app,
  dialog: { showErrorBox: mocks.showErrorBox },
  session: { defaultSession: {} },
}));
vi.mock("./daemon/daemon", () => ({
  Daemon: vi.fn(function Daemon() {
    return mocks.daemon;
  }),
}));
vi.mock("./ui/window", () => ({
  MainWindow: vi.fn(function MainWindow() {
    return mocks.window;
  }),
}));
vi.mock("./updates/updater", () => ({
  Updater: vi.fn(function Updater() {
    return { start: vi.fn(), checkForUpdates: vi.fn() };
  }),
}));
vi.mock("./notifications/notifications", () => ({ createNotifications: vi.fn(() => ({})) }));
vi.mock("./hostApi", () => ({
  createHostApi: vi.fn(() => ({})),
  registerHostApi: vi.fn(() => mocks.calls.push("hostApi")),
}));
vi.mock("./ui/menu", () => ({ configureApplicationMenu: vi.fn() }));
vi.mock("./browser/permissions", () => ({ registerPermissionPolicy: vi.fn() }));
vi.mock("./browser/workspaceFileProtocol", () => ({ registerWorkspaceFileProtocol: vi.fn() }));
vi.mock("./daemon/settings", () => ({
  readStopDaemonOnQuit: mocks.readStopDaemonOnQuit,
  writeStopDaemonOnQuit: vi.fn(),
}));
vi.mock("./browser/history", () => ({ pruneBrowserHistory: mocks.pruneBrowserHistory }));
vi.mock("./os/env", () => ({ isDevMode: mocks.isDevMode }));

import { DesktopApp } from "./app";

async function startApp(): Promise<void> {
  await new DesktopApp().start();
}

function fire(event: string, ...args: unknown[]): void {
  mocks.handlers.get(event)?.(...args);
}

/** Lets the before-quit promise chain (confirm → shutdown → quit) settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe("DesktopApp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.handlers.clear();
    mocks.calls.length = 0;
    mocks.app.on.mockImplementation((event: string, handler: (...args: unknown[]) => void) => {
      mocks.handlers.set(event, handler);
    });
    mocks.daemon.ensureStarted.mockImplementation(async () => mocks.calls.push("daemon"));
    mocks.daemon.stop.mockResolvedValue(undefined);
    mocks.window.show.mockImplementation(() => mocks.calls.push("window"));
    mocks.window.showMessageBox.mockResolvedValue({ response: 1 });
    mocks.readStopDaemonOnQuit.mockResolvedValue(false);
    mocks.pruneBrowserHistory.mockResolvedValue(undefined);
    mocks.isDevMode.mockReturnValue(false);
  });

  it("registers the host API and shows the window before starting the daemon", async () => {
    await startApp();

    expect(mocks.calls).toEqual(["hostApi", "window", "daemon"]);
  });

  it("shows an error and exits when the daemon fails to start", async () => {
    mocks.daemon.ensureStarted.mockRejectedValue(new Error("port in use"));

    await startApp();
    await settle();

    expect(mocks.showErrorBox).toHaveBeenCalledWith("Yishan could not start", expect.stringContaining("port in use"));
    expect(mocks.app.exit).toHaveBeenCalledWith(1);
  });

  it("quits after confirmation and shutdown, keeping the daemon running by default", async () => {
    await startApp();
    const event = { preventDefault: vi.fn() };

    fire("before-quit", event);
    await settle();

    expect(event.preventDefault).toHaveBeenCalled();
    expect(mocks.pruneBrowserHistory).toHaveBeenCalled();
    expect(mocks.daemon.stop).not.toHaveBeenCalled();
    expect(mocks.app.quit).toHaveBeenCalledOnce();
  });

  it("stops the daemon on quit when the user opted in", async () => {
    mocks.readStopDaemonOnQuit.mockResolvedValue(true);
    await startApp();

    fire("before-quit", { preventDefault: vi.fn() });
    await settle();

    expect(mocks.daemon.stop).toHaveBeenCalledOnce();
  });

  it("keeps running when the user cancels the quit", async () => {
    await startApp();
    mocks.window.showMessageBox.mockResolvedValue({ response: 0 });

    fire("before-quit", { preventDefault: vi.fn() });
    await settle();

    expect(mocks.pruneBrowserHistory).not.toHaveBeenCalled();
    expect(mocks.app.quit).not.toHaveBeenCalled();
  });

  it("does not ask again when the confirmed quit re-enters before-quit", async () => {
    await startApp();
    fire("before-quit", { preventDefault: vi.fn() });
    await settle();
    const event = { preventDefault: vi.fn() };

    fire("before-quit", event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(mocks.window.showMessageBox).toHaveBeenCalledOnce();
  });

  it("keeps the app alive on macOS when the last window closes", async () => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "darwin" });
    try {
      await startApp();
      fire("window-all-closed");
      expect(mocks.app.quit).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform });
    }
  });
});
