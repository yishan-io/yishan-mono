import { join } from "node:path";
import { BrowserWindow, type WebContents, dialog, nativeTheme } from "electron";
import { desktopHostEventChannels } from "../../shared/contracts/desktopBridge/channels";
import type { OpenLocalFolderDialogInput } from "../../shared/contracts/desktopBridge/window";
import type { HostEventEnvelope } from "../../shared/contracts/hostEvents";

/** The theme's app backgrounds, which the window shows before its page paints, as the page's splash does. */
const WINDOW_BACKGROUND = { light: "#f7f8fa", dark: "#2b3038" } as const;

export type MainWindowOptions = {
  /** Returns true when the app is in a quit flow (macOS close should destroy). */
  shouldAllowClose: () => boolean;
  /** A browser tab's `<webview>` attached its guest page. */
  onWebviewAttached?: (contents: WebContents) => void;
};

/** App bindings using the primary modifier (Cmd/Ctrl) that a focused webview must not also handle. */
const webviewReservedKeys = new Set(["/", "w", "y", "n", "t", "b", "l", "p", "o", "z", "backspace", "delete"]);
const webviewReservedShiftKeys = new Set(["b", "r", "f", "g", "w"]);

function isToggleDevToolsShortcut(input: Electron.Input): boolean {
  if (input.type !== "keyDown" && input.type !== "rawKeyDown") {
    return false;
  }

  const normalizedKey = input.key.trim().toLowerCase();
  if (normalizedKey === "f12") {
    return true;
  }

  if (normalizedKey !== "i") {
    return false;
  }

  if (process.platform === "darwin") {
    return input.meta && input.alt;
  }

  return input.control && input.shift;
}

function isPrimaryShortcutModifierPressed(input: Electron.Input): boolean {
  return process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
}

function isWebviewReservedShortcut(input: Electron.Input): boolean {
  if (!isPrimaryShortcutModifierPressed(input) || input.alt) {
    return false;
  }
  const normalizedKey = input.key.trim().toLowerCase();
  if (input.shift) {
    return webviewReservedShiftKeys.has(normalizedKey);
  }
  return webviewReservedKeys.has(normalizedKey) || /^[1-9]$/.test(normalizedKey);
}

function isWorkspaceNavigationShortcut(input: Electron.Input): boolean {
  if (input.type !== "keyDown" && input.type !== "rawKeyDown") {
    return false;
  }

  const normalizedKey = input.key.trim().toLowerCase();
  return input.control && input.meta && !input.alt && !input.shift && (normalizedKey === "j" || normalizedKey === "k");
}

function sendWebviewKeydown(mainWebContents: WebContents, input: Electron.Input): void {
  mainWebContents.send(desktopHostEventChannels.event, {
    name: "webview.keydown",
    payload: {
      key: input.key,
      code: input.code,
      ctrlKey: input.control,
      metaKey: input.meta,
      shiftKey: input.shift,
      altKey: input.alt,
    },
  } satisfies HostEventEnvelope);
}

/** Schemes the renderer can open through `openLink`; any other URL is dropped. */
const forwardedLinkSchemes = new Set(["http:", "https:", "mailto:"]);

/** Asks the renderer to open a URL through `openLink` (browser tab or OS browser) when its scheme is allowed. */
function forwardLinkToRenderer(mainWebContents: WebContents, url: string): void {
  if (!URL.canParse(url) || !forwardedLinkSchemes.has(new URL(url).protocol)) {
    return;
  }
  mainWebContents.send(desktopHostEventChannels.event, {
    name: "webview.url.open",
    payload: { url },
  } satisfies HostEventEnvelope);
}

/**
 * True when `url` leaves the app page now loaded. The dev server's origin may
 * navigate within itself; a bundled `file:` page (opaque origin) only to itself.
 */
function leavesAppPage(currentUrl: string, url: string): boolean {
  if (!URL.canParse(currentUrl) || !URL.canParse(url)) {
    return true;
  }
  const current = new URL(currentUrl);
  const next = new URL(url);
  if (current.origin !== "null") {
    return current.origin !== next.origin;
  }
  return current.protocol !== next.protocol || current.pathname !== next.pathname;
}

/**
 * Keeps the app page in its window: a `window.open` never creates a popup and
 * a link never navigates the app away. Web links open through `openLink` instead.
 */
function guardMainWindowLinks(mainWebContents: WebContents): void {
  mainWebContents.setWindowOpenHandler((details) => {
    forwardLinkToRenderer(mainWebContents, details.url);
    return { action: "deny" };
  });
  mainWebContents.on("will-navigate", (event, url) => {
    if (!leavesAppPage(mainWebContents.getURL(), url)) {
      return;
    }
    event.preventDefault();
    forwardLinkToRenderer(mainWebContents, url);
  });
}

/**
 * MainWindow — one owner for main BrowserWindow construction, input routing,
 * webview guest handling, focus, and window-state helpers.
 */
export class MainWindow {
  private window: BrowserWindow | null = null;

  constructor(private readonly options: MainWindowOptions) {}

  /** The underlying BrowserWindow, or null once destroyed. */
  get browserWindow(): BrowserWindow | null {
    return this.window;
  }

  get webContentsId(): number | undefined {
    return this.window?.webContents?.id;
  }

  /** Creates and wires the main window. Idempotent while one exists. */
  create(): BrowserWindow {
    if (this.window) {
      return this.window;
    }

    const { shouldAllowClose } = this.options;
    const mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      minWidth: 900,
      minHeight: 600,
      titleBarStyle: "hiddenInset",
      backgroundColor: WINDOW_BACKGROUND[nativeTheme.shouldUseDarkColors ? "dark" : "light"],
      webPreferences: {
        preload: join(__dirname, "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: true,
      },
    });

    // On macOS, intercept the window close to hide instead of destroy,
    // allowing the app to stay in the Dock. During a quit flow, allow
    // the close to proceed so the app can fully terminate.
    if (process.platform === "darwin") {
      mainWindow.on("close", (event) => {
        if (!shouldAllowClose()) {
          event.preventDefault();
          mainWindow.hide();
        }
      });
    }

    guardMainWindowLinks(mainWindow.webContents);

    mainWindow.webContents.on("before-input-event", (inputEvent, input) => {
      if (isToggleDevToolsShortcut(input)) {
        mainWindow.webContents.toggleDevTools();
        inputEvent.preventDefault();
        return;
      }

      if (isWorkspaceNavigationShortcut(input)) {
        inputEvent.preventDefault();
        sendWebviewKeydown(mainWindow.webContents, input);
      }
    });

    mainWindow.webContents.on("did-attach-webview", (_event, webviewContents) => {
      this.options.onWebviewAttached?.(webviewContents);
      webviewContents.on("before-input-event", (_inputEvent, input) => {
        if (isToggleDevToolsShortcut(input)) {
          mainWindow.webContents.toggleDevTools();
          _inputEvent.preventDefault();
          return;
        }

        if (input.type !== "keyDown" && input.type !== "rawKeyDown") {
          return;
        }

        sendWebviewKeydown(mainWindow.webContents, input);

        // Let native edit shortcuts reach Chromium, but suppress known app-level
        // bindings so they don't trigger both page/menu behavior and app actions.
        if (isWebviewReservedShortcut(input)) {
          _inputEvent.preventDefault();
        }
      });

      // Forward popup/new-window requests from <webview> guests (Cmd+Click, target="_blank",
      // window.open) to the renderer so they open as in-app browser tabs instead of popups.
      webviewContents.setWindowOpenHandler((details) => {
        mainWindow.webContents.send(desktopHostEventChannels.event, {
          name: "webview.url.open",
          payload: { url: details.url },
        } satisfies HostEventEnvelope);
        return { action: "deny" };
      });
    });

    mainWindow.on("closed", () => {
      if (this.window === mainWindow) {
        this.window = null;
      }
    });

    this.window = mainWindow;
    return mainWindow;
  }

  /** Loads the renderer (dev URL in dev, bundled index.html otherwise). */
  loadRenderer(): void {
    if (!this.window) {
      return;
    }
    const rendererUrl = process.env.ELECTRON_RENDERER_URL;
    if (rendererUrl) {
      void this.window.loadURL(rendererUrl);
      this.window.webContents.openDevTools({ mode: "detach" });
    } else {
      void this.window.loadFile(join(__dirname, "..", "renderer", "index.html"));
    }
  }

  /** Focuses the window, recreating it when it was closed (macOS dock activate). */
  show(): void {
    if (this.window && !this.window.isDestroyed()) {
      this.focus();
      return;
    }
    this.create();
    this.loadRenderer();
  }

  /** Sends one host event to the renderer; dropped while no window exists. */
  send(event: HostEventEnvelope): void {
    this.window?.webContents.send(desktopHostEventChannels.event, event);
  }

  /** Shows a modal message box over the window when one exists. */
  async showMessageBox(options: Electron.MessageBoxOptions): Promise<Electron.MessageBoxReturnValue> {
    return this.window ? await dialog.showMessageBox(this.window, options) : await dialog.showMessageBox(options);
  }

  /** Opens the native directory picker; resolves null when cancelled. */
  async pickFolder(input?: OpenLocalFolderDialogInput): Promise<string | null> {
    const options: Electron.OpenDialogOptions = {
      properties: ["openDirectory", "createDirectory"],
      defaultPath: input?.startingFolder?.trim() || undefined,
    };
    const selection = this.window
      ? await dialog.showOpenDialog(this.window, options)
      : await dialog.showOpenDialog(options);
    return selection.canceled ? null : (selection.filePaths[0] ?? null);
  }

  /** Shows and focuses the window. */
  focus(): void {
    if (this.window && !this.window.isDestroyed()) {
      this.window.show();
      this.window.focus();
    }
  }

  /** Returns the fullscreen state, or false when no window exists. */
  isFullscreen(): boolean {
    return this.window?.isFullScreen() ?? false;
  }
}
