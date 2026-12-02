import { app, clipboard, ipcMain } from "electron";
import { desktopHostChannels } from "../shared/contracts/desktopBridge/channels";
import type { DesktopHostBridge } from "../shared/contracts/desktopBridge/desktopBridge";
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
  stopDaemonOnQuit: { get(): boolean; set(value: boolean): Promise<void> };
};

/** Maps every renderer-facing host method to its main-process implementation. */
export function createHostApi({
  window,
  daemon,
  updater,
  notifications,
  stopDaemonOnQuit,
}: HostApiDependencies): HostApi {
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
      writeText: (text) => {
        clipboard.writeText(String(text ?? ""));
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
      readLog: (source) =>
        source === "system" || source === "account"
          ? readDaemonLog(source)
          : { ok: false, error: "Unknown daemon log source." },
      getStopOnQuit: () => stopDaemonOnQuit.get(),
      setStopOnQuit: async (value) => {
        await stopDaemonOnQuit.set(value);
        return ok;
      },
    },
  };
}

/** Registers one `ipcMain.handle` per host channel, forwarding the renderer arguments unchanged. */
export function registerHostApi(api: HostApi): void {
  for (const [area, methods] of Object.entries(desktopHostChannels)) {
    const handlers = api[area as keyof HostApi] as Record<string, (...args: unknown[]) => unknown>;
    for (const [method, channel] of Object.entries(methods)) {
      const handler = handlers[method];
      if (!handler) throw new Error(`Missing host API handler for ${channel}`);
      ipcMain.handle(channel, (_event, ...args: unknown[]) => handler(...args));
    }
  }
}
