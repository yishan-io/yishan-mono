import { beforeEach, describe, expect, it, vi } from "vitest";
import { desktopHostChannels, desktopHostEventChannels } from "../shared/contracts/desktopBridge/channels";
import type { DesktopBridge, DesktopHostBridge } from "../shared/contracts/desktopBridge/desktopBridge";

const mocks = vi.hoisted(() => ({
  exposeInMainWorld: vi.fn(),
  getPathForFile: vi.fn(),
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
}));

vi.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: mocks.exposeInMainWorld },
  ipcRenderer: { invoke: mocks.invoke, on: mocks.on, removeListener: mocks.removeListener },
  webUtils: { getPathForFile: mocks.getPathForFile },
}));

const hostCallArguments = {
  app: { getVersion: [] },
  window: { pickFolder: [{ startingFolder: "/tmp" }], isFullscreen: [], focus: [] },
  apps: {
    list: [],
    openEntry: [{ workspaceWorktreePath: "/tmp", appId: "vscode" }],
    openUrl: [{ url: "https://example.com" }],
  },
  clipboard: { readFiles: [], writeText: ["text"] },
  files: {
    realPath: ["/tmp/path"],
    copy: [{ sourcePaths: ["/tmp/source"], destinationDirectory: "/tmp/destination" }],
    writeBase64: [{ absolutePath: "/tmp/file", contentBase64: "dGVzdA==" }],
  },
  history: {
    load: [],
    append: [{ entry: { url: "https://example.com", title: "Example", visitedAt: "2026-08-20" } }],
  },
  devtools: {
    console: [{ webContentsId: 7 }],
    network: [{ webContentsId: 7, failedOnly: false }],
    responseBody: [{ webContentsId: 7, requestId: "r1" }],
    snapshot: [{ webContentsId: 7, selector: "main" }],
    screenshot: [{ webContentsId: 7, fullPage: true }],
    evaluate: [{ webContentsId: 7, expression: "1 + 1" }],
    click: [{ webContentsId: 7, ref: 12 }],
    type: [{ webContentsId: 7, ref: 12, text: "hi" }],
  },
  notifications: {
    show: [{ title: "Title" }],
    playSound: [{ soundId: "chime", volume: 1 }],
    requestMicrophone: [],
  },
  updates: { getPending: [], dismiss: [], check: [], download: [], install: [] },
  daemon: { getInfo: [], restart: [], readLog: [], getStopOnQuit: [], setStopOnQuit: [true] },
} satisfies { [Area in keyof DesktopHostBridge]: Record<keyof DesktopHostBridge[Area], unknown[]> };

const hostCalls = Object.entries(hostCallArguments).flatMap(([area, methods]) =>
  Object.entries(methods).map(([method, args]) => [`${area}.${method}`, area, method, args] as const),
);

async function loadPreloadBridge(): Promise<{
  bridge: DesktopBridge;
  desktop: { getPathForFile: (file: File) => string };
}> {
  await import("./preload");
  const bridge = mocks.exposeInMainWorld.mock.calls.find(([name]) => name === "__YISHAN__")?.[1] as
    | DesktopBridge
    | undefined;
  const desktop = mocks.exposeInMainWorld.mock.calls.find(([name]) => name === "desktop")?.[1] as
    | { getPathForFile: (file: File) => string }
    | undefined;
  expect(bridge).toBeDefined();
  expect(desktop).toBeDefined();
  return { bridge: bridge as DesktopBridge, desktop: desktop as { getPathForFile: (file: File) => string } };
}

describe("preload bridge", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("exposes the platform and resolves dropped file paths through electron", async () => {
    const { desktop } = await loadPreloadBridge();

    expect(mocks.exposeInMainWorld).toHaveBeenCalledWith(
      "desktop",
      expect.objectContaining({ platform: process.platform }),
    );
    desktop.getPathForFile("file" as unknown as File);
    expect(mocks.getPathForFile).toHaveBeenCalledWith("file");
  });

  it.each(hostCalls)("invokes %s on its exact channel and arguments", async (_name, area, method, args) => {
    const { bridge } = await loadPreloadBridge();
    const methods = bridge.host[area as keyof DesktopHostBridge] as Record<
      string,
      (...parameters: unknown[]) => unknown
    >;
    const channels = desktopHostChannels[area as keyof typeof desktopHostChannels] as Record<string, string>;

    methods[method]?.(...args);

    expect(mocks.invoke).toHaveBeenCalledWith(channels[method], ...args);
  });

  it("subscribes and removes the same event listener", async () => {
    const { bridge } = await loadPreloadBridge();
    const listener = vi.fn();
    const unsubscribe = bridge.events.subscribe(listener);
    const registeredHandler = mocks.on.mock.calls[0]?.[1];

    expect(registeredHandler).toBeDefined();
    expect(mocks.on).toHaveBeenCalledWith(desktopHostEventChannels.event, registeredHandler);
    (registeredHandler as (event: unknown, envelope: unknown) => void)({}, { name: "app.update.changed" });
    expect(listener).toHaveBeenCalledWith({ name: "app.update.changed" });

    unsubscribe();
    expect(mocks.removeListener).toHaveBeenCalledWith(desktopHostEventChannels.event, registeredHandler);
  });
});
