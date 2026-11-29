import { getDesktopHostBridge } from "@renderer/platform/hostBridge";

/** App-level effects through the main process: window state, app version and auto-update. */

/** Returns whether the main desktop window currently runs in fullscreen mode. */
export async function getMainWindowFullscreenState() {
  return await getDesktopHostBridge().getMainWindowFullscreenState();
}

/** Reads the currently running desktop app version. */
export async function getDesktopAppVersion(): Promise<string> {
  return await getDesktopHostBridge().getDesktopAppVersion();
}

/** Reads one pending update payload, if any. */
export async function getPendingDesktopUpdate() {
  return await getDesktopHostBridge().getPendingUpdate();
}

/** Dismisses the update prompt. */
export function dismissDesktopUpdate(): void {
  void getDesktopHostBridge().dismissUpdate();
}

/** Downloads the pending update. */
export function downloadDesktopUpdate() {
  return getDesktopHostBridge().downloadUpdate();
}

/** Installs the downloaded update. */
export function installDesktopUpdate() {
  return getDesktopHostBridge().installUpdate();
}
