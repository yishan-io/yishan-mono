import { resolve } from "node:path";
import { app, clipboard, dialog, session } from "electron";
import type { AppActionPayload } from "../shared/contracts/actions";
import { desktopHostEventChannels } from "../shared/contracts/desktopBridge/channels";
import type { HostEventEnvelope } from "../shared/contracts/hostEvents";
import { configureApplicationMenu } from "./app/menu";
import { loginAndRestartDaemon } from "./auth/accountSwitch";
import { getAuthStatus } from "./auth/cliAuth";
import {
  appendBrowserHistoryEntry,
  flushBrowserHistoryPruneCheck,
  loadBrowserHistoryGroups,
} from "./browser/browserHistory";
import { readExternalClipboardSourcePathsFromSystem } from "./clipboard/externalFileClipboardReader";
import { getDaemonQuitOnExit, setDaemonQuitOnExit } from "./daemon/daemonExitPreference";
import { DaemonHost } from "./daemon/daemonHost";
import { DaemonManager } from "./daemon/daemonManager";
import { listDetectedExternalAppIds } from "./external-app/externalAppLauncher";
import { openExternalUrl } from "./external-app/externalUrlLauncher";
import { openWorkspaceEntry } from "./external-app/workspaceEntryLauncher";
import { copyFiles, resolveRealPath, writeFileBase64 } from "./files/fileSystemOperations";
import { type DesktopHostHandlers, registerHostIpc } from "./ipc/hostIpc";
import { wireAppLifecycle } from "./lifecycle/appLifecycle";
import { prepareForRestart } from "./lifecycle/restartPreparation";
import { createNotificationHost } from "./notifications/notificationHost";
import { registerWorkspaceFileProtocol } from "./protocol/workspaceFileProtocol";
import { isDevMode } from "./runtime/environment";
import { registerPermissionPolicy } from "./security/permissionPolicy";
import { UpdateRuntime } from "./updates/updateRuntime";
import { pickLocalFolder } from "./window/folderPicker";
import { MainWindow } from "./window/mainWindow";

type DispatchActionOptions = {
  focusApp?: boolean;
};

/**
 * Owns Electron desktop lifecycle and main window bootstrap.
 */
export class DesktopApplication {
  private readonly mainWindow = new MainWindow({ shouldAllowClose: () => this.isQuitting });
  private readonly updateRuntime = new UpdateRuntime(app, {
    sendEvent: (event) => this.sendHostEvent(event),
    focusApp: () => this.focusMainWindow(),
    prepareForRestart: () => this.prepareForRestart(),
  });
  private readonly daemonManager = new DaemonManager();
  private readonly daemonHost = new DaemonHost(this.daemonManager, getDaemonQuitOnExit, setDaemonQuitOnExit);
  private readonly notificationHost = createNotificationHost();
  private isQuitting = false;
  private pendingProtocolUrl: string | null = null;

  /**
   * Starts the desktop app and exits on startup failure.
   */
  static run() {
    const desktopApplication = new DesktopApplication();

    const gotSingleInstanceLock = app.requestSingleInstanceLock();
    if (!gotSingleInstanceLock) {
      app.quit();
      return;
    }

    desktopApplication.pendingProtocolUrl = desktopApplication.extractAuthCallbackUrlFromArgv(process.argv);

    app.on("second-instance", (_event, argv) => {
      const callbackUrl = desktopApplication.extractAuthCallbackUrlFromArgv(argv);
      if (callbackUrl) {
        desktopApplication.handleProtocolCallbackUrl(callbackUrl);
      }
    });

    desktopApplication.start().catch(async (error: unknown) => {
      console.error("Failed to start desktop application", error);
      try {
        await desktopApplication.daemonManager.stop();
      } catch (stopError) {
        console.warn("Failed to stop daemon service after startup failure", stopError);
      } finally {
        app.exit(1);
      }
    });
  }

  /**
   * Binds Electron lifecycle hooks and creates the initial window.
   */
  private async start(): Promise<void> {
    await app.whenReady();
    registerWorkspaceFileProtocol();
    registerPermissionPolicy(
      session.defaultSession,
      (webContentsId) => webContentsId === this.mainWindow.webContentsId,
    );

    const defaultAppEntry = process.argv[1];
    if (process.defaultApp && defaultAppEntry) {
      app.setAsDefaultProtocolClient("yishan", process.execPath, [resolve(defaultAppEntry)]);
    } else {
      app.setAsDefaultProtocolClient("yishan");
    }

    // Override the runtime app name so native menus, About dialog, and
    // other OS-level surfaces show "Yishan" instead of the scoped
    // package name "@yishan-io/desktop".
    app.setName("Yishan");

    // Pre-load daemon settings so before-quit has the correct value even
    // when the user never opens the Settings view during this session.
    try {
      this.daemonHost.setCachedQuitOnExit(await getDaemonQuitOnExit());
    } catch (error: unknown) {
      console.warn("Failed to load daemon quit-on-exit setting:", error);
      this.daemonHost.setCachedQuitOnExit(false);
    }

    await this.daemonManager.ensureStarted();
    registerHostIpc(this.createHostHandlers());
    this.mainWindow.create();
    this.mainWindow.loadRenderer();
    configureApplicationMenu({
      appName: "Yishan",
      devMode: isDevMode(),
      dispatchAction: (payload, options) => {
        this.dispatchAction(payload, options);
      },
      checkForUpdates: () => {
        void this.updateRuntime.handleManualUpdateCheck();
      },
    });
    this.updateRuntime.startAutoUpdates();

    wireAppLifecycle(app, {
      confirmQuit: () => this.confirmQuit(),
      runBeforeQuitCleanup: () => this.prepareForRestart(false),
      onProtocolUrl: (callbackUrl) => this.handleProtocolCallbackUrl(callbackUrl),
      onActivate: () => {
        if (this.mainWindow.browserWindow && !this.mainWindow.browserWindow.isDestroyed()) {
          this.mainWindow.focus();
        } else {
          this.mainWindow.create();
          this.mainWindow.loadRenderer();
        }
      },
      isQuitting: () => this.isQuitting,
      setQuitting: (quitting) => {
        this.isQuitting = quitting;
      },
      takePendingProtocolUrl: () => {
        const callbackUrl = this.pendingProtocolUrl;
        this.pendingProtocolUrl = null;
        return callbackUrl;
      },
    });
  }

  private extractAuthCallbackUrlFromArgv(argv: string[]): string | null {
    for (const argument of argv) {
      if (argument.startsWith("yishan://auth/callback")) {
        return argument;
      }
    }

    return null;
  }

  private handleProtocolCallbackUrl(callbackUrl: string): void {
    if (!callbackUrl.startsWith("yishan://auth/callback")) {
      return;
    }

    this.focusMainWindow();
  }

  /** Maps every renderer-facing host method to its main-process implementation. */
  private createHostHandlers(): DesktopHostHandlers {
    const { daemonHost, mainWindow, notificationHost, updateRuntime } = this;
    const ok = { ok: true as const };
    return {
      getDesktopAppVersion: () => app.getVersion(),
      openLocalFolderDialog: (input) => pickLocalFolder(mainWindow.browserWindow, input),
      toggleMainWindowMaximized: () => {
        mainWindow.toggleMaximized();
        return ok;
      },
      getMainWindowFullscreenState: () => ({ isFullscreen: mainWindow.isFullscreen() }),
      openEntryInExternalApp: openWorkspaceEntry,
      listDetectedExternalAppIds,
      openExternalUrl: ({ url }) => openExternalUrl(url),
      readExternalClipboardSourcePaths: readExternalClipboardSourcePathsFromSystem,
      resolveRealPath,
      copyFiles,
      writeFileBase64,
      loadBrowserHistory: loadBrowserHistoryGroups,
      appendBrowserHistory: async ({ entry }) => {
        await appendBrowserHistoryEntry(entry);
        return ok;
      },
      dispatchNotification: (input) => notificationHost.dispatch(input),
      playNotificationSound: (input) => notificationHost.playSound(input),
      requestMicrophoneAccess: () => notificationHost.requestMicrophoneAccess(),
      getPendingUpdate: () => updateRuntime.getPendingUpdate(),
      dismissUpdate: async () => {
        await updateRuntime.dismissUpdate();
        return ok;
      },
      checkForUpdates: async () => {
        await updateRuntime.handleManualUpdateCheck();
        return ok;
      },
      downloadUpdate: () => updateRuntime.download(),
      installUpdate: () => updateRuntime.install(),
      getAuthStatus: () => getAuthStatus(),
      login: () => loginAndRestartDaemon(() => daemonHost.restartForAccountSwitch()),
      getDaemonInfo: () => daemonHost.getInfo(),
      restartDaemon: () => daemonHost.restart(),
      readDaemonLog: (source) =>
        source === "system" || source === "account"
          ? daemonHost.readLog(source)
          : { ok: false, error: "Unknown daemon log source." },
      getDaemonQuitOnExit: () => daemonHost.getQuitOnExit(),
      setDaemonQuitOnExit: (value) => daemonHost.setQuitOnExit(value),
      writeClipboardText: (text) => {
        clipboard.writeText(String(text ?? ""));
        return ok;
      },
    };
  }

  private async prepareForRestart(markQuitIntent = true): Promise<void> {
    await prepareForRestart({
      markQuitting: () => {
        if (markQuitIntent) this.isQuitting = true;
      },
      flushHistory: flushBrowserHistoryPruneCheck,
      shouldStopDaemon: () => isDevMode() || this.daemonHost.shouldStopOnExit(),
      stopDaemon: () => this.daemonManager.stop(),
    });
  }

  private async confirmQuit(): Promise<boolean> {
    const messageBoxOptions: Electron.MessageBoxOptions = {
      type: "question",
      buttons: ["Cancel", "Quit"],
      defaultId: 0,
      cancelId: 0,
      title: "Quit Yishan?",
      message: "Are you sure you want to quit Yishan?",
      noLink: true,
    };

    const window = this.mainWindow.browserWindow;
    const result = window
      ? await dialog.showMessageBox(window, messageBoxOptions)
      : await dialog.showMessageBox(messageBoxOptions);

    return result.response === 1;
  }

  /** Focuses the main window when menu actions should bring the app forward. */
  private focusMainWindow(): void {
    this.mainWindow.focus();
  }

  /** Sends one host event to the renderer. */
  private sendHostEvent(event: HostEventEnvelope): void {
    this.mainWindow.browserWindow?.webContents.send(desktopHostEventChannels.event, event);
  }

  /** Forwards one native menu action to renderer listeners. */
  private dispatchAction(payload: AppActionPayload, options?: DispatchActionOptions): void {
    this.sendHostEvent({ name: "app.action", payload });

    if (options?.focusApp) {
      this.focusMainWindow();
    }
  }
}
