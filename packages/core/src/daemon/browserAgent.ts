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

/** One browser request of an agent; `args` depends on `op`. */
export type BrowserAgentRequest = {
  requestId: string;
  workspaceId: string;
  /** Empty: the workspace's tab shown last. */
  tabId?: string;
  op: BrowserAgentOp;
  args: unknown;
};
