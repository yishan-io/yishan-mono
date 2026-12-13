import { app, clipboard, ipcMain } from "electron";
import { desktopHostChannels } from "../shared/contracts/desktopBridge/channels";
import type { DesktopHostBridge } from "../shared/contracts/desktopBridge/desktopBridge";
import type { PageDevtools } from "./browser/devtools/pageDevtools";
import { appendHistory, loadHistory } from "./browser/history";
import type { Daemon } from "./daemon/daemon";
import { readDaemonLog } from "./daemon/logs";
import type { createNotifications } from "./notifications/notifications";
import { readClipboardFilePaths } from "./os/clipboard";
import { listInstalledApps, openExternalUrl, openWorkspaceEntry } from "./os/externalApps";
import { copyFiles, resolveRealPath, writeFileBase64 } from "./os/fileSystem";
import type { MainWindow } from "./ui/window";
import type { Updater } from "./updates/updater";

type Handler<Method> = Method extends (...args: infer Args) => infer Result
  ? (...args: Args) => Result | Awaited<Result>
  : never;

/** Main-process implementation of every renderer-facing host method; sync or async results are both accepted. */
export type HostApi = {
  [Area in keyof DesktopHostBridge]: {
    [Method in keyof DesktopHostBridge[Area]]: Handler<DesktopHostBridge[Area][Method]>;
  };
};

export type HostApiDependencies = {
  window: MainWindow;
  daemon: Daemon;
  updater: Updater;
  notifications: ReturnType<typeof createNotifications>;
  devtools: PageDevtools;
};

/** Maps every renderer-facing host method to its main-process implementation. */
function createHostApi({ window, daemon, updater, notifications, devtools }: HostApiDependencies): HostApi {
  const ok = { ok: true as const };
  return {
    app: {
      getVersion: () => app.getVersion(),
    },
    window: {
      pickFolder: (input) => window.pickFolder(input),
      isFullscreen: () => window.isFullscreen(),
      focus: () => {
        window.focus();
        return ok;
      },
    },
    apps: {
      list: listInstalledApps,
      openEntry: openWorkspaceEntry,
      openUrl: ({ url }) => openExternalUrl(url),
    },
    clipboard: {
      readFiles: readClipboardFilePaths,
      writeText: async (text) => {
        await clipboard.writeText(String(text ?? ""));
        return ok;
      },
    },
    files: {
      realPath: resolveRealPath,
      copy: copyFiles,
      writeBase64: writeFileBase64,
    },
    history: {
      load: loadHistory,
      append: async ({ entry }) => {
        await appendHistory(entry);
        return ok;
      },
    },
    devtools: {
      console: (input) => devtools.page(input.webContentsId).console(input),
      network: (input) => devtools.page(input.webContentsId).network(input),
      responseBody: (input) => devtools.page(input.webContentsId).responseBody(input),
      snapshot: (input) => devtools.page(input.webContentsId).snapshot(input),
      screenshot: (input) => devtools.page(input.webContentsId).screenshot(input),
      evaluate: (input) => devtools.page(input.webContentsId).evaluate(input),
      click: (input) => devtools.page(input.webContentsId).click(input),
      type: (input) => devtools.page(input.webContentsId).type(input),
    },
    notifications: {
      show: (input) => notifications.dispatch(input),
      playSound: (input) => notifications.playSound(input),
      requestMicrophone: () => notifications.requestMicrophoneAccess(),
    },
    updates: {
      getPending: () => updater.getPendingUpdate(),
      dismiss: async () => {
        await updater.dismiss();
        return ok;
      },
      check: async () => {
        await updater.checkForUpdates();
        return ok;
      },
      download: () => updater.download(),
      install: () => updater.install(),
    },
    daemon: {
      getInfo: () => daemon.getInfo(),
      restart: () => daemon.restart(),
      readLog: () => readDaemonLog(),
      getStopOnQuit: () => daemon.stopOnQuit,
      setStopOnQuit: async (value) => {
        await daemon.setStopOnQuit(value);
        return ok;
      },
    },
  };
}

/** Registers one `ipcMain.handle` per host channel, forwarding the renderer arguments unchanged. */
export function registerHostApi(dependencies: HostApiDependencies): void {
  const api = createHostApi(dependencies);
  for (const [area, methods] of Object.entries(desktopHostChannels)) {
    const handlers = api[area as keyof HostApi] as Record<string, (...args: unknown[]) => unknown>;
    for (const [method, channel] of Object.entries(methods)) {
      const handler = handlers[method];
      if (!handler) throw new Error(`Missing host API handler for ${channel}`);
      ipcMain.handle(channel, (_event, ...args: unknown[]) => handler(...args));
    }
  }
}
