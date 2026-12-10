import { beforeEach, describe, expect, it, vi } from "vitest";
import { MainWindow } from "./window";

const dialogMocks = vi.hoisted(() => ({ showOpenDialog: vi.fn() }));

const windowMocks = vi.hoisted(() => {
  const instance = {
    on: vi.fn(),
    hide: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    isMaximized: vi.fn(() => false),
    maximize: vi.fn(),
    unmaximize: vi.fn(),
    isFullScreen: vi.fn(() => false),
    isDestroyed: vi.fn(() => false),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    webContents: {
      id: 100,
      on: vi.fn(),
      send: vi.fn(),
      toggleDevTools: vi.fn(),
      openDevTools: vi.fn(),
      setWindowOpenHandler: vi.fn(),
      getURL: vi.fn(() => "http://localhost:5173/"),
    },
  };
  return {
    instance,
    constructorMock: vi.fn(),
  };
});

vi.mock("electron", () => ({
  BrowserWindow: windowMocks.constructorMock,
  dialog: dialogMocks,
  nativeTheme: { shouldUseDarkColors: false },
}));

class BrowserWindowMock {
  constructor() {
    windowMocks.constructorMock();
    Object.assign(this, windowMocks.instance);
  }
}

import { desktopHostEventChannels } from "../../shared/contracts/desktopBridge/channels";

// The electron mock above provides a constructable BrowserWindow; use the real
// import only for the assertion on the constructor call.
const BrowserWindow = windowMocks.constructorMock;

describe("MainWindow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    windowMocks.constructorMock.mockImplementation(function BrowserWindowCtor() {
      return windowMocks.instance;
    });
  });

  it("creates one BrowserWindow with the workspace web preferences", () => {
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    expect(BrowserWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 1200,
        height: 800,
        webPreferences: expect.objectContaining({
          contextIsolation: true,
          nodeIntegration: false,
          webviewTag: true,
        }),
      }),
    );
    expect(owner.webContentsId).toBe(100);
  });

  it("is idempotent while a window exists", () => {
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    owner.create();
    expect(BrowserWindow).toHaveBeenCalledTimes(1);
  });

  it("clears the handle when destroyed", () => {
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    // invoke the closed handler
    const closedHandler = windowMocks.instance.on.mock.calls.find(([event]) => event === "closed")?.[1];
    closedHandler?.();
    expect(owner.webContentsId).toBeUndefined();
  });

  it("hides on macOS close when not quitting", () => {
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    const closeHandler = windowMocks.instance.on.mock.calls.find(([event]) => event === "close")?.[1];
    const event = { preventDefault: vi.fn() };
    closeHandler?.(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(windowMocks.instance.hide).toHaveBeenCalled();
  });

  it("loads the bundled renderer when no dev URL is set", () => {
    vi.stubEnv("ELECTRON_RENDERER_URL", undefined);
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    owner.loadRenderer();
    expect(windowMocks.instance.loadFile).toHaveBeenCalled();
  });

  it("focuses and shows the window", () => {
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    owner.focus();
    expect(windowMocks.instance.show).toHaveBeenCalled();
    expect(windowMocks.instance.focus).toHaveBeenCalled();
  });

  it("reports fullscreen", () => {
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    expect(owner.isFullscreen()).toBe(false);
  });

  it("sends webview open-url events to the renderer", () => {
    const owner = new MainWindow({ shouldAllowClose: () => false });
    owner.create();
    const attachHandler = windowMocks.instance.webContents.on.mock.calls.find(
      ([event]) => event === "did-attach-webview",
    )?.[1];
    const guestWebContents = {
      on: vi.fn(),
      setWindowOpenHandler: vi.fn((handler: (details: { url: string }) => { action: string }) => {
        const result = handler({ url: "https://example.com" });
        expect(result).toEqual({ action: "deny" });
      }),
    };
    attachHandler?.(null, guestWebContents);
    expect(windowMocks.instance.webContents.send).toHaveBeenCalledWith(
      desktopHostEventChannels.event,
      expect.objectContaining({ name: "webview.url.open", payload: { url: "https://example.com" } }),
    );
  });
});

describe("MainWindow link guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    windowMocks.constructorMock.mockImplementation(function BrowserWindowCtor() {
      return windowMocks.instance;
    });
  });

  function createWindowOpenHandler(): (details: { url: string }) => { action: string } {
    new MainWindow({ shouldAllowClose: () => false }).create();
    return windowMocks.instance.webContents.setWindowOpenHandler.mock.calls[0]?.[0];
  }

  function createWillNavigateHandler(): (event: { preventDefault: () => void }, url: string) => void {
    new MainWindow({ shouldAllowClose: () => false }).create();
    return windowMocks.instance.webContents.on.mock.calls.find(([event]) => event === "will-navigate")?.[1];
  }

  it("denies a window.open of a web link and opens it through the renderer", () => {
    const handler = createWindowOpenHandler();
    expect(handler({ url: "https://example.com/a" })).toEqual({ action: "deny" });
    expect(windowMocks.instance.webContents.send).toHaveBeenCalledWith(desktopHostEventChannels.event, {
      name: "webview.url.open",
      payload: { url: "https://example.com/a" },
    });
  });

  it("denies a window.open of any other scheme without forwarding it", () => {
    const handler = createWindowOpenHandler();
    expect(handler({ url: "file:///etc/passwd" })).toEqual({ action: "deny" });
    expect(handler({ url: "javascript:alert(1)" })).toEqual({ action: "deny" });
    expect(handler({ url: "about:blank" })).toEqual({ action: "deny" });
    expect(windowMocks.instance.webContents.send).not.toHaveBeenCalled();
  });

  it("stops a navigation away from the app page and opens the link instead", () => {
    const handler = createWillNavigateHandler();
    const event = { preventDefault: vi.fn() };
    handler(event, "https://example.com/");
    expect(event.preventDefault).toHaveBeenCalled();
    expect(windowMocks.instance.webContents.send).toHaveBeenCalledWith(
      desktopHostEventChannels.event,
      expect.objectContaining({ name: "webview.url.open", payload: { url: "https://example.com/" } }),
    );
  });

  it("lets the dev server navigate within its own origin", () => {
    const handler = createWillNavigateHandler();
    const event = { preventDefault: vi.fn() };
    handler(event, "http://localhost:5173/index.html");
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("keeps a bundled page from navigating to another file", () => {
    windowMocks.instance.webContents.getURL.mockReturnValue("file:///app/renderer/index.html");
    const handler = createWillNavigateHandler();
    const other = { preventDefault: vi.fn() };
    handler(other, "file:///app/renderer/notes.md");
    expect(other.preventDefault).toHaveBeenCalled();
    expect(windowMocks.instance.webContents.send).not.toHaveBeenCalled();

    const same = { preventDefault: vi.fn() };
    handler(same, "file:///app/renderer/index.html");
    expect(same.preventDefault).not.toHaveBeenCalled();
  });
});

describe("MainWindow.pickFolder", () => {
  beforeEach(() => {
    dialogMocks.showOpenDialog.mockReset();
  });

  it("returns null when the native dialog is cancelled", async () => {
    dialogMocks.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: ["/ignored"] });

    const owner = new MainWindow({ shouldAllowClose: () => false });
    await expect(owner.pickFolder({ startingFolder: " /workspace " })).resolves.toBeNull();
    expect(dialogMocks.showOpenDialog).toHaveBeenCalledWith({
      properties: ["openDirectory", "createDirectory"],
      defaultPath: "/workspace",
    });
  });

  it("parents the dialog to the main window when it exists", async () => {
    windowMocks.constructorMock.mockImplementation(function BrowserWindowCtor() {
      return windowMocks.instance;
    });
    dialogMocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ["/workspace"] });

    const owner = new MainWindow({ shouldAllowClose: () => false });
    const browserWindow = owner.create();
    await expect(owner.pickFolder()).resolves.toBe("/workspace");
    expect(dialogMocks.showOpenDialog).toHaveBeenCalledWith(browserWindow, {
      properties: ["openDirectory", "createDirectory"],
      defaultPath: undefined,
    });
  });
});
