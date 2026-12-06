import type {
  PageConsoleQuery,
  PageElementQuery,
  PageEvaluateQuery,
  PageNetworkQuery,
  PageResponseBodyQuery,
  PageScreenshotQuery,
  PageSnapshotQuery,
  PageTypeQuery,
} from "./desktopBridge/devtools";

/**
 * Agents' requests for the browser tabs, as the daemon sends them to the
 * browser host (`apps/cli/internal/browser`). The desktop answers each with
 * `browser.respond`.
 */
export type BrowserAgentOp =
  | "list"
  | "open"
  | "reload"
  | "console"
  | "network"
  | "responseBody"
  | "snapshot"
  | "screenshot"
  | "evaluate"
  | "click"
  | "type";

export type BrowserAgentRequest = {
  requestId: string;
  workspaceId: string;
  /** Empty: the workspace's tab shown last. */
  tabId?: string;
  op: BrowserAgentOp;
  args: unknown;
};

type WithoutTarget<Query> = Omit<Query, "webContentsId">;

/** The arguments of each op. */
export type BrowserAgentArgs = {
  list: Record<string, never>;
  /** Opens `url`: in the tab that shows it (reloading it), the named tab, a blank tab, or a new one. */
  open: { url: string };
  reload: Record<string, never>;
  console: WithoutTarget<PageConsoleQuery>;
  network: WithoutTarget<PageNetworkQuery>;
  responseBody: WithoutTarget<PageResponseBodyQuery>;
  snapshot: WithoutTarget<PageSnapshotQuery>;
  screenshot: WithoutTarget<PageScreenshotQuery>;
  /** The actions run only on local development pages (the main process checks). */
  evaluate: WithoutTarget<PageEvaluateQuery>;
  click: WithoutTarget<PageElementQuery>;
  type: WithoutTarget<PageTypeQuery>;
};

/** One browser tab of the workspace. */
export type BrowserAgentTab = {
  tabId: string;
  url: string;
  title: string;
  /** Selected in its pane. */
  shown: boolean;
};

/** How a page load ended, for `open`, `reload`, `click` and `type` (when they started no load, how the page is). */
export type BrowserAgentLoad = BrowserAgentTab & {
  /** Still loading when the wait ended. */
  loading: boolean;
  /** Why the main document failed to load. */
  loadError?: string;
  /** Errors on the console and failed requests of this load so far. */
  consoleErrors: number;
  failedRequests: number;
};
