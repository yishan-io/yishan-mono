import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type {
  BrowserAgentArgs,
  BrowserAgentLoad,
  BrowserAgentRequest,
  BrowserAgentTab,
} from "@shared/contracts/browserAgent";
import { getWebview, isWebviewShown } from "../runtime/webviewRegistry";
import { type BrowserSession, browserSessionStore } from "../state/browserSessionStore";
import { type LoadOutcome, waitForAttachedWebview, waitForLoad, webContentsIdOf } from "./pageLoad";
import { agentUrl, pickOpenTab, pickTab, tabsOf } from "./pickTab";

/** How long a new tab may take to create and attach its page. */
const ATTACH_TIMEOUT_MS = 10_000;
/** How long `open` and `reload` wait for the page to load. */
const LOAD_TIMEOUT_MS = 20_000;
/** How long a revealed tab gets to lay out before a screenshot. */
const REVEAL_SETTLE_MS = 400;

/** Runs an agent's browser request on a tab of its workspace and returns the op's result. */
export async function runAgentRequest(request: BrowserAgentRequest): Promise<unknown> {
  const args = (request.args ?? {}) as Record<string, unknown>;
  switch (request.op) {
    case "list":
      return { tabs: listTabs(request.workspaceId) };
    case "open":
      return openPage(request, args as BrowserAgentArgs["open"]);
    case "reload":
      return reloadPage(request);
    case "screenshot":
      return screenshot(request, args as BrowserAgentArgs["screenshot"]);
    case "console":
    case "network":
    case "responseBody":
    case "snapshot":
      return readPage(request, args);
    default:
      throw new Error(`Unknown browser request: ${String(request.op)}`);
  }
}

function listTabs(workspaceId: string): BrowserAgentTab[] {
  const { sessions, lastShownAt } = browserSessionStore.getState();
  return tabsOf(sessions, lastShownAt, workspaceId).map(describeTab);
}

function describeTab(session: BrowserSession): BrowserAgentTab {
  const webview = getWebview(session.id);
  return {
    tabId: session.id,
    url: (webview && safeUrl(webview)) || session.url,
    title: session.title,
    shown: isWebviewShown(session.id),
  };
}

/** Opens the URL (see `pickOpenTab`), shows its tab and waits for the page to load. */
async function openPage(request: BrowserAgentRequest, args: BrowserAgentArgs["open"]): Promise<BrowserAgentLoad> {
  const url = agentUrl(args.url);
  const store = browserSessionStore.getState();
  const target = pickOpenTab(store.sessions, store.lastShownAt, request.workspaceId, url, request.tabId);
  const existing = target ? getWebview(target.id) : undefined;
  const tabId = target?.id ?? store.open({ workspaceId: request.workspaceId, url, reuseExisting: false });
  // An attached page reports the load it is asked for; a new one is waited for until it attaches.
  const pending =
    existing && webContentsIdOf(existing) !== undefined ? waitForLoad(existing, LOAD_TIMEOUT_MS) : undefined;
  if (target) {
    store.requestNavigation(target.id, url);
    store.reveal(target.id);
  }
  const outcome = pending ? await pending : await loadNewPage(tabId);
  return summarizeLoad(tabId, outcome);
}

async function loadNewPage(tabId: string): Promise<LoadOutcome> {
  const webview = await waitForAttachedWebview(tabId, ATTACH_TIMEOUT_MS);
  return waitForLoad(webview, LOAD_TIMEOUT_MS);
}

async function reloadPage(request: BrowserAgentRequest): Promise<BrowserAgentLoad> {
  const { session, webview } = attachedTab(request);
  const pending = waitForLoad(webview, LOAD_TIMEOUT_MS);
  webview.reload();
  return summarizeLoad(session.id, await pending);
}

/** The load's outcome with the tab's address and how many errors it logged so far. */
async function summarizeLoad(tabId: string, outcome: LoadOutcome): Promise<BrowserAgentLoad> {
  const session = browserSessionStore.getState().sessions[tabId];
  const webview = getWebview(tabId);
  const webContentsId = webview ? webContentsIdOf(webview) : undefined;
  const tab = session ? describeTab(session) : { tabId, url: "", title: "", shown: false };
  if (webContentsId === undefined) return { ...tab, ...outcome, consoleErrors: 0, failedRequests: 0 };
  const devtools = getDesktopHostBridge().devtools;
  // A limit of 0 returns no entries; `omitted` counts the matching ones.
  const [errors, failures] = await Promise.all([
    devtools.console({ webContentsId, levels: ["error"], limit: 0 }),
    devtools.network({ webContentsId, failedOnly: true, limit: 0 }),
  ]);
  return { ...tab, ...outcome, consoleErrors: errors.omitted, failedRequests: failures.omitted };
}

/** Reads the page through the main process's DevTools access. */
async function readPage(request: BrowserAgentRequest, args: Record<string, unknown>): Promise<unknown> {
  const { session, webContentsId } = attachedTab(request);
  const devtools = getDesktopHostBridge().devtools;
  const input = { ...args, webContentsId };
  switch (request.op) {
    case "console":
      return { tabId: session.id, ...(await devtools.console(input)) };
    case "network":
      return { tabId: session.id, ...(await devtools.network(input)) };
    case "responseBody":
      return { tabId: session.id, ...(await devtools.responseBody(input as typeof input & { requestId: string })) };
    default:
      return { tabId: session.id, ...(await devtools.snapshot(input)) };
  }
}

/** Captures the tab, first showing it when it is not on screen (a hidden page has no size). */
async function screenshot(request: BrowserAgentRequest, args: BrowserAgentArgs["screenshot"]): Promise<unknown> {
  const { session, webContentsId } = attachedTab(request);
  if (!isWebviewShown(session.id)) {
    browserSessionStore.getState().reveal(session.id);
    await new Promise((resolve) => setTimeout(resolve, REVEAL_SETTLE_MS));
    if (!isWebviewShown(session.id)) {
      throw new Error("The browser tab is not on screen (its workspace is not shown), so it cannot be captured");
    }
  }
  return { tabId: session.id, ...(await getDesktopHostBridge().devtools.screenshot({ ...args, webContentsId })) };
}

/** The request's tab with its attached page; throws for a blank or not yet loaded tab. */
function attachedTab(request: BrowserAgentRequest) {
  const { sessions, lastShownAt } = browserSessionStore.getState();
  const session = pickTab(sessions, lastShownAt, request.workspaceId, request.tabId);
  const webview = getWebview(session.id);
  const webContentsId = webview ? webContentsIdOf(webview) : undefined;
  if (!session.url || !webview || webContentsId === undefined) {
    throw new Error(`Browser tab ${session.id} has not opened a page yet; open one first`);
  }
  return { session, webview, webContentsId };
}

function safeUrl(webview: Electron.WebviewTag): string {
  try {
    return webview.getURL();
  } catch {
    return "";
  }
}
