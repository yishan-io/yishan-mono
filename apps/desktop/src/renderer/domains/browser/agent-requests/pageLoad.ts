import { getWebview } from "../runtime/webviewRegistry";

const POLL_MS = 100;

/** A navigation that has not started by then is taken as done (nothing to load). */
const START_GRACE_MS = 1500;

export type LoadOutcome = { loading: boolean; loadError?: string };

/** The webview's guest id, or undefined while it is not attached. */
export function webContentsIdOf(webview: Electron.WebviewTag): number | undefined {
  try {
    return webview.getWebContentsId();
  } catch {
    return undefined;
  }
}

/** Waits until the tab's webview exists and its page is attached. */
export async function waitForAttachedWebview(tabId: string, timeoutMs: number): Promise<Electron.WebviewTag> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const webview = getWebview(tabId);
    if (webview && webContentsIdOf(webview) !== undefined) return webview;
    if (Date.now() >= deadline) throw new Error("The browser tab did not start its page in time");
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/**
 * Waits for the webview's current or next load to stop, or `timeoutMs`
 * (then `loading` is true); with no load started after `startGraceMs` it
 * ends. Records why the main document failed to load.
 */
export function waitForLoad(
  webview: Electron.WebviewTag,
  timeoutMs: number,
  startGraceMs = START_GRACE_MS,
): Promise<LoadOutcome> {
  return new Promise((resolve) => {
    let started = isLoading(webview);
    let loadError: string | undefined;
    const onStart = () => {
      started = true;
      loadError = undefined;
    };
    const onStop = () => {
      if (started) finish(false);
    };
    const onFail = (event: Event) => {
      const detail = event as {
        errorCode?: number;
        errorDescription?: string;
        validatedURL?: string;
        isMainFrame?: boolean;
      };
      // -3 is an aborted load (a redirect or a new navigation), not a failure.
      if (detail.isMainFrame === false || detail.errorCode === -3) return;
      loadError = `${detail.errorDescription || "Load failed"}: ${detail.validatedURL ?? ""}`.trim();
    };
    const grace = setTimeout(() => {
      if (!started && !isLoading(webview)) finish(false);
    }, startGraceMs);
    const timer = setTimeout(() => finish(true), timeoutMs);
    webview.addEventListener("did-start-loading", onStart);
    webview.addEventListener("did-stop-loading", onStop);
    webview.addEventListener("did-fail-load", onFail);

    function finish(loading: boolean) {
      clearTimeout(grace);
      clearTimeout(timer);
      webview.removeEventListener("did-start-loading", onStart);
      webview.removeEventListener("did-stop-loading", onStop);
      webview.removeEventListener("did-fail-load", onFail);
      resolve(loadError ? { loading, loadError } : { loading });
    }
  });
}

function isLoading(webview: Electron.WebviewTag): boolean {
  try {
    return webview.isLoading();
  } catch {
    return false;
  }
}
