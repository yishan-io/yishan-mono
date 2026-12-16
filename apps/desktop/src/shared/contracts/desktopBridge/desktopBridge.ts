import type { HostEventEnvelope } from "../hostEvents";
import type { AppendBrowserHistoryInput, LoadBrowserHistoryResult } from "./browser";
import type { DaemonInfoResult, DaemonLogResult, DaemonRestartResult } from "./daemon";
import type {
  PageActionResult,
  PageConsoleQuery,
  PageConsoleResult,
  PageElementQuery,
  PageEvaluateQuery,
  PageEvaluateResult,
  PageNetworkQuery,
  PageNetworkResult,
  PageResponseBodyQuery,
  PageResponseBodyResult,
  PageScreenshotQuery,
  PageScreenshotResult,
  PageSnapshotQuery,
  PageSnapshotResult,
  PageTypeQuery,
} from "./devtools";
import type {
  CopyFilesInput,
  CopyFilesResult,
  ExternalAppId,
  ExternalClipboardReadOutcome,
  OpenEntryInExternalAppInput,
  OpenExternalUrlInput,
  OpenExternalUrlResult,
  ResolveRealPathResult,
  WriteFileBase64Input,
  WriteFileBase64Result,
} from "./files";
import type {
  DispatchNotificationInput,
  NotificationDispatchResult,
  NotificationSoundPreviewResult,
  PlayNotificationSoundInput,
} from "./notifications";
import type { DesktopUpdateEventPayload } from "./updates";
import type { OpenLocalFolderDialogInput } from "./window";

/** Renderer-facing host methods, grouped by area; each maps to one `desktop:host/<area>.<method>` channel. */
export type DesktopHostBridge = {
  app: {
    getVersion: () => Promise<string>;
  };

  window: {
    pickFolder: (input?: OpenLocalFolderDialogInput) => Promise<string | null>;
    isFullscreen: () => Promise<boolean>;
    focus: () => Promise<{ ok: true }>;
  };

  apps: {
    list: () => Promise<ExternalAppId[]>;
    openEntry: (input: OpenEntryInExternalAppInput) => Promise<{ ok: true }>;
    openUrl: (input: OpenExternalUrlInput) => Promise<OpenExternalUrlResult>;
  };

  clipboard: {
    readFiles: () => Promise<ExternalClipboardReadOutcome>;
    writeText: (text: string) => Promise<{ ok: true }>;
  };

  files: {
    realPath: (path: string) => Promise<ResolveRealPathResult>;
    copy: (input: CopyFilesInput) => Promise<CopyFilesResult>;
    writeBase64: (input: WriteFileBase64Input) => Promise<WriteFileBase64Result>;
  };

  history: {
    load: () => Promise<LoadBrowserHistoryResult>;
    append: (input: AppendBrowserHistoryInput) => Promise<{ ok: true }>;
  };

  /** A browser tab page through the DevTools Protocol, for agents. */
  devtools: {
    console: (input: PageConsoleQuery) => Promise<PageConsoleResult>;
    network: (input: PageNetworkQuery) => Promise<PageNetworkResult>;
    responseBody: (input: PageResponseBodyQuery) => Promise<PageResponseBodyResult>;
    snapshot: (input: PageSnapshotQuery) => Promise<PageSnapshotResult>;
    screenshot: (input: PageScreenshotQuery) => Promise<PageScreenshotResult>;
    /** Actions, only on local development pages. */
    evaluate: (input: PageEvaluateQuery) => Promise<PageEvaluateResult>;
    click: (input: PageElementQuery) => Promise<PageActionResult>;
    type: (input: PageTypeQuery) => Promise<PageActionResult>;
  };

  notifications: {
    show: (input: DispatchNotificationInput) => Promise<NotificationDispatchResult>;
    playSound: (input: PlayNotificationSoundInput) => Promise<NotificationSoundPreviewResult>;
    requestMicrophone: () => Promise<{ granted: boolean }>;
  };

  updates: {
    getPending: () => Promise<DesktopUpdateEventPayload | null>;
    dismiss: () => Promise<{ ok: true }>;
    check: () => Promise<{ ok: true }>;
    download: () => Promise<{ ok: true } | { ok: false; error: string }>;
    install: () => Promise<{ ok: true }>;
  };

  daemon: {
    getInfo: () => Promise<DaemonInfoResult>;
    restart: () => Promise<DaemonRestartResult>;
    readLog: () => Promise<DaemonLogResult>;
    getStopOnQuit: () => Promise<boolean>;
    setStopOnQuit: (value: boolean) => Promise<{ ok: true }>;
  };
};

export type DesktopRpcEventBridge = {
  subscribe: (listener: (envelope: HostEventEnvelope) => void) => () => void;
};

export type DesktopBridge = {
  host: DesktopHostBridge;
  events: DesktopRpcEventBridge;
};

export type {
  AppendBrowserHistoryInput,
  BrowserHistoryEntry,
  BrowserHistoryGroup,
  LoadBrowserHistoryResult,
} from "./browser";

export type { DaemonInfoResult, DaemonLogResult, DaemonRestartResult } from "./daemon";
export type * from "./devtools";
export type {
  CopyFilesInput,
  CopyFilesResult,
  ExternalAppId,
  ExternalClipboardReadOutcome,
  OpenEntryInExternalAppInput,
  OpenExternalUrlInput,
  OpenExternalUrlResult,
  ResolveRealPathResult,
  WriteFileBase64Input,
  WriteFileBase64Result,
} from "./files";

export type {
  DispatchNotificationInput,
  NotificationDispatchResult,
  NotificationSoundPreviewResult,
  PlayNotificationSoundInput,
} from "./notifications";

export type { DesktopUpdateEventPayload } from "./updates";

export type { OpenLocalFolderDialogInput } from "./window";
