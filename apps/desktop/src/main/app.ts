import { app, dialog, session } from "electron";
import { getErrorMessage } from "../shared/errors/getErrorMessage";
import { pruneBrowserHistory } from "./browser/history";
import { registerPermissionPolicy } from "./browser/permissions";
import { registerWorkspaceFileProtocol } from "./browser/workspaceFileProtocol";
import { Daemon } from "./daemon/daemon";
import { readStopDaemonOnQuit, writeStopDaemonOnQuit } from "./daemon/settings";
import { createHostApi, registerHostApi } from "./hostApi";
import { createNotifications } from "./notifications/notifications";
import { isDevMode } from "./os/env";
import { configureApplicationMenu } from "./ui/menu";
import { MainWindow } from "./ui/window";
import { Updater } from "./updates/updater";

/**
 * The desktop app. Startup order:
 *   1. single-instance lock (a second launch focuses the existing window)
 *   2. app ready → file protocol, permission policy, app name, daemon settings
 *   3. host API → main window → menu → update checks → lifecycle handlers
 *   4. daemon start in the background; the renderer waits for it through getDaemonInfo
 *
 * Quitting asks for confirmation, then runs shutdown(): prune browser history and,
 * in development or when the user opted in, stop the daemon. Installing an update
 * runs the same shutdown() before the installer quits the app.
 */
export class DesktopApp {
  readonly window = new MainWindow({ shouldAllowClose: () => this.quitting });
  private readonly daemon = new Daemon();
  private readonly notifications = createNotifications();
  private readonly updater = new Updater(app, {
    sendEvent: (event) => this.window.send(event),
    focusWindow: () => this.window.focus(),
    shutdown: () => this.shutdown(),
  });
  /** True once a quit is under way; lets the macOS window close instead of hiding. */
  private quitting = false;
  private stopDaemonOnQuit = false;

  async start(): Promise<void> {
    await app.whenReady();
    // Show "Yishan" in native menus and dialogs instead of the package name.
    app.setName("Yishan");
    registerWorkspaceFileProtocol();
    registerPermissionPolicy(session.defaultSession, (webContentsId) => webContentsId === this.window.webContentsId);
    this.stopDaemonOnQuit = await readStopDaemonOnQuit();

    registerHostApi(
      createHostApi({
        window: this.window,
        daemon: this.daemon,
        updater: this.updater,
        notifications: this.notifications,
        stopDaemonOnQuit: {
          get: () => this.stopDaemonOnQuit,
          set: async (value) => {
            await writeStopDaemonOnQuit(value);
            this.stopDaemonOnQuit = value;
          },
        },
      }),
    );
    this.window.show();
    configureApplicationMenu({
      appName: "Yishan",
      devMode: isDevMode(),
      dispatchAction: (payload, options) => {
        this.window.send({ name: "app.action", payload });
        if (options?.focusApp) this.window.focus();
      },
      checkForUpdates: () => void this.updater.checkForUpdates(),
    });
    this.updater.start();
    this.bindLifecycle();
    this.startDaemon();
  }

  /** Starts the daemon without blocking the window; a failed start is fatal. */
  private startDaemon(): void {
    this.daemon.ensureStarted().catch(async (error: unknown) => {
      console.error("Failed to start the daemon", error);
      dialog.showErrorBox(
        "Yishan could not start",
        `The background service failed to start.\n\n${getErrorMessage(error)}`,
      );
      await this.daemon.stop().catch((stopError: unknown) => {
        console.warn("Failed to stop the daemon after a failed start", stopError);
      });
      app.exit(1);
    });
  }

  private bindLifecycle(): void {
    app.on("activate", () => this.window.show());
    app.on("window-all-closed", () => {
      if (process.platform !== "darwin" || this.quitting) app.quit();
    });

    let quitConfirmed = false;
    app.on("before-quit", (event) => {
      this.quitting = true;
      if (quitConfirmed) return;
      event.preventDefault();
      void this.confirmQuit().then(async (confirmed) => {
        if (!confirmed) {
          this.quitting = false;
          return;
        }
        quitConfirmed = true;
        await this.shutdown();
        app.quit();
      });
    });
  }

  private async confirmQuit(): Promise<boolean> {
    const { response } = await this.window.showMessageBox({
      type: "question",
      buttons: ["Cancel", "Quit"],
      defaultId: 0,
      cancelId: 0,
      title: "Quit Yishan?",
      message: "Are you sure you want to quit Yishan?",
      noLink: true,
    });
    return response === 1;
  }

  /** Best-effort exit work shared by quit and update install; failures are logged, never thrown. */
  private async shutdown(): Promise<void> {
    this.quitting = true;
    await pruneBrowserHistory().catch((error: unknown) => {
      console.warn("Failed to prune browser history during shutdown", getErrorMessage(error));
    });
    if (!isDevMode() && !this.stopDaemonOnQuit) return;
    await this.daemon.stop().catch((error: unknown) => {
      console.warn("Failed to stop the daemon during shutdown", getErrorMessage(error));
    });
  }
}

/** Entry point: takes the single-instance lock and starts the app, exiting on a startup failure. */
export function startApp(): void {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  const desktopApp = new DesktopApp();
  app.on("second-instance", () => desktopApp.window.show());
  desktopApp.start().catch((error: unknown) => {
    console.error("Failed to start the desktop app", error);
    app.exit(1);
  });
}
