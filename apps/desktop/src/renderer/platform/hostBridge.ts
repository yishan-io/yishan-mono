import type { DesktopBridge, DesktopHostBridge } from "../../main/bridge/desktopBridge";

/**
 * Desktop host bridge access (desktop7 Phase 27).
 *
 * The Electron preload bridge (main-process IPC surface) is not daemon RPC;
 * it lives here so root RPC keeps only connection/wire/subscription code and
 * callers never import transport just for the bridge. Dependency rule: this
 * module may import `main/bridge/desktopBridge` types only.
 */

/** The preload-provided bridge; absent outside Electron (tests, plain browser). */
function readPreloadBridge(): DesktopBridge | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  return (window as typeof window & { __YISHAN__?: DesktopBridge }).__YISHAN__;
}

/** Returns the main-process event channel, or undefined when there is no bridge (events are then never delivered). */
export function getDesktopEventBridge(): DesktopBridge["events"] | undefined {
  return readPreloadBridge()?.events;
}

/** Returns the main-process command surface; throws when there is no bridge. */
export function getDesktopHostBridge(): DesktopHostBridge {
  const host = readPreloadBridge()?.host;
  if (!host) {
    throw new Error("Desktop host bridge is unavailable.");
  }

  return host;
}

export type {
  BrowserHistoryGroup,
  DaemonInfoResult,
  DaemonLogSource,
  DesktopHostBridge,
} from "../../main/bridge/desktopBridge";
