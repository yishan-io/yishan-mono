import { app, clipboard, ipcMain } from "electron";
import { desktopHostChannels } from "../shared/contracts/desktopBridge/channels";
import type { DesktopHostBridge } from "../shared/contracts/desktopBridge/desktopBridge";
import { appendBrowserHistoryEntry, loadBrowserHistoryGroups } from "./browser/history";
import type { Daemon } from "./daemon/daemon";
import { readDaemonLog } from "./daemon/logs";
import type { createNotifications } from "./notifications/notifications";
import { readClipboardFilePaths } from "./os/clipboard";
import { listDetectedExternalAppIds, openExternalUrl, openWorkspaceEntry } from "./os/externalApps";
import { copyFiles, resolveRealPath, writeFileBase64 } from "./os/fileSystem";
import type { MainWindow } from "./ui/window";
import type { Updater } from "./updates/updater";

/** Main-process implementation of every renderer-facing host method; sync or async results are both accepted. */
export type HostApi = {
  [Method in keyof DesktopHostBridge]: (
    ...args: Parameters<DesktopHostBridge[Method]>
  ) => ReturnType<DesktopHostBridge[Method]> | Awaited<ReturnType<DesktopHostBridge[Method]>>;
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
    getDesktopAppVersion: () => app.getVersion(),

    openLocalFolderDialog: (input) => window.pickFolder(input),
    toggleMainWindowMaximized: () => {
      window.toggleMaximized();
      return ok;
    },
    getMainWindowFullscreenState: () => ({ isFullscreen: window.isFullscreen() }),
    focusMainWindow: () => {
      window.focus();
      return ok;
    },

    openEntryInExternalApp: openWorkspaceEntry,
    listDetectedExternalAppIds,
    openExternalUrl: ({ url }) => openExternalUrl(url),
    readExternalClipboardSourcePaths: readClipboardFilePaths,
    writeClipboardText: (text) => {
      clipboard.writeText(String(text ?? ""));
      return ok;
    },
    resolveRealPath,
    copyFiles,
    writeFileBase64,

    loadBrowserHistory: loadBrowserHistoryGroups,
    appendBrowserHistory: async ({ entry }) => {
      await appendBrowserHistoryEntry(entry);
      return ok;
    },

    dispatchNotification: (input) => notifications.dispatch(input),
    playNotificationSound: (input) => notifications.playSound(input),
    requestMicrophoneAccess: () => notifications.requestMicrophoneAccess(),

    getPendingUpdate: () => updater.getPendingUpdate(),
    dismissUpdate: async () => {
      await updater.dismiss();
      return ok;
    },
    checkForUpdates: async () => {
      await updater.checkForUpdates();
      return ok;
    },
    downloadUpdate: () => updater.download(),
    installUpdate: () => updater.install(),

    getDaemonInfo: () => daemon.getInfo(),
    restartDaemon: () => daemon.restart(),
    readDaemonLog: (source) =>
      source === "system" || source === "account"
        ? readDaemonLog(source)
        : { ok: false, error: "Unknown daemon log source." },
    getDaemonQuitOnExit: () => stopDaemonOnQuit.get(),
    setDaemonQuitOnExit: async (value) => {
      await stopDaemonOnQuit.set(value);
      return ok;
    },
  };
}

/** Registers one `ipcMain.handle` per host channel, forwarding the renderer arguments unchanged. */
export function registerHostApi(api: HostApi): void {
  for (const method of Object.keys(desktopHostChannels) as Array<keyof DesktopHostBridge>) {
    const handler = api[method] as (...args: unknown[]) => unknown;
    ipcMain.handle(desktopHostChannels[method], (_event, ...args: unknown[]) => handler(...args));
  }
}
