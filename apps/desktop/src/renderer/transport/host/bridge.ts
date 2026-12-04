import type { DesktopBridge, DesktopHostBridge } from "@shared/contracts/desktopBridge/desktopBridge";

/**
 * The connection to the main process: the Electron preload bridge. Its contract
 * (methods, payloads, channel names) lives in @shared/contracts/desktopBridge.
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
