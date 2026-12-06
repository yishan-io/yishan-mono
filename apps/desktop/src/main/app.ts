import { app, dialog, session, shell } from "electron";
import { getErrorMessage } from "../shared/errors/getErrorMessage";
import { ownAddresses } from "./browser/devtools/devAddress";
import { PageDevtools } from "./browser/devtools/pageDevtools";
import { scaleDownPng } from "./browser/devtools/scaleDownPng";
import { pruneHistory } from "./browser/history";
import { applyPermissionPolicy } from "./browser/permissions";
import { registerWorkspaceFileProtocol } from "./browser/workspaceFileProtocol";
import { Daemon } from "./daemon/daemon";
import { type HomeMarker, upgradeReportPath } from "./daemon/upgrade";
import { registerHostApi } from "./hostApi";
import { createNotifications } from "./notifications/notifications";
import { isDevMode } from "./os/env";
import { setAppMenu } from "./ui/menu";
import { MainWindow } from "./ui/window";
import { Updater } from "./updates/updater";

/**
 * The desktop app. Startup order:
 *   1. single-instance lock (a second launch focuses the existing window)
 *   2. app ready → file protocol, permission policy, app name, daemon settings
 *   3. host API → main window → menu → update checks → lifecycle handlers
 *   4. daemon start in the background; the renderer waits for it through getDaemonInfo. A home of an older
 *      version is upgraded first, with a notice while it runs and a warning when something was not converted.
 *
 * Quitting asks for confirmation, then runs shutdown(): prune browser history and,
 * in development or when the user ticks "Also stop the daemon" in the dialog, stop the daemon.
 * The checkbox starts from the saved stop-on-quit setting (off by default). Installing an update
 * runs the same shutdown() with the saved setting before the installer quits the app.
 */
export class DesktopApp {
  private readonly devtools = new PageDevtools(scaleDownPng, ownAddresses);
  readonly window = new MainWindow({
    shouldAllowClose: () => this.quitting,
    onWebviewAttached: (contents) => this.devtools.track(contents),
  });

  private readonly daemon = new Daemon({
    upgrade: { onStart: () => this.showUpgradeNotice(), onFinish: (marker) => this.finishUpgradeNotice(marker) },
  });

  private upgradeNotice: AbortController | null = null;
  private readonly notifications = createNotifications();
  private readonly updater = new Updater(app, {
    sendEvent: (event) => this.window.send(event),
    focusWindow: () => this.window.focus(),
    shutdown: () => this.shutdown(),
  });

  /** True once a quit is under way; lets the macOS window close instead of hiding. */
  private quitting = false;

  async start(): Promise<void> {
    await app.whenReady();
    // Show "Yishan" in native menus and dialogs instead of the package name.
    app.setName("Yishan");
    registerWorkspaceFileProtocol();
    applyPermissionPolicy(session.defaultSession, (webContentsId) => webContentsId === this.window.webContentsId);
    await this.daemon.loadSettings();

    registerHostApi({
      window: this.window,
      daemon: this.daemon,
      updater: this.updater,
      notifications: this.notifications,
      devtools: this.devtools,
    });
    this.window.show();
    setAppMenu({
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

  /** Tells the user why the app waits: the upgrade backs up and converts the data of an older version. */
  private showUpgradeNotice(): void {
    const notice = new AbortController();
    this.upgradeNotice = notice;
    void this.window
      .showMessageBox({
        type: "info",
        title: "Upgrading Yishan",
        message: "Yishan is upgrading the data of the previous version.",
        detail: "It backs up the data first, then converts it. This can take a minute.",
        buttons: ["OK"],
        signal: notice.signal,
      })
      .catch(() => {});
  }

  /** Closes the upgrade notice, and warns when the upgrade left files it could not convert. */
  private finishUpgradeNotice(marker: HomeMarker | null): void {
    this.upgradeNotice?.abort();
    this.upgradeNotice = null;
    const problems = marker?.problems ?? [];
    if (!marker || problems.length === 0) return;
    const report = upgradeReportPath(marker);
    void this.window
      .showMessageBox({
        type: "warning",
        title: "Some data was not upgraded",
        message: `Yishan could not convert ${problems.length} memory file(s). They are unchanged.`,
        detail: `${problems.join("\n")}\n\nRun "yishan upgrade --retry" to try again.`,
        buttons: report ? ["Open Report", "OK"] : ["OK"],
        defaultId: report ? 1 : 0,
      })
      .then(({ response }) => {
        if (report && response === 0) void shell.openPath(report);
      })
      .catch(() => {});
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
      void this.confirmQuit().then(async ({ confirmed, stopDaemon }) => {
        if (!confirmed) {
          this.quitting = false;
          return;
        }
        quitConfirmed = true;
        await this.shutdown(stopDaemon);
        app.quit();
      });
    });
  }

  /** Asks to quit; outside development the dialog also offers to stop the daemon for this quit. */
  private async confirmQuit(): Promise<{ confirmed: boolean; stopDaemon: boolean }> {
    const offerStopDaemon = !isDevMode();
    const { response, checkboxChecked } = await this.window.showMessageBox({
      type: "question",
      buttons: ["Cancel", "Quit"],
      defaultId: 0,
      cancelId: 0,
      title: "Quit Yishan?",
      message: "Are you sure you want to quit Yishan?",
      ...(offerStopDaemon && {
        checkboxLabel: "Also stop the daemon (agents and terminals stop running)",
        checkboxChecked: this.daemon.stopOnQuit,
      }),
      noLink: true,
    });
    return { confirmed: response === 1, stopDaemon: offerStopDaemon ? checkboxChecked : true };
  }

  /**
   * Best-effort exit work shared by quit and update install; failures are logged, never thrown.
   * Stops the daemon in development, or when stopDaemon (default: the saved setting) is true.
   */
  private async shutdown(stopDaemon = this.daemon.stopOnQuit): Promise<void> {
    this.quitting = true;
    await pruneHistory().catch((error: unknown) => {
      console.warn("Failed to prune browser history during shutdown", getErrorMessage(error));
    });
    if (!isDevMode() && !stopDaemon) return;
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
