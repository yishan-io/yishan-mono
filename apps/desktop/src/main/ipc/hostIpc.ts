import { ipcMain } from "electron";
import { desktopHostChannels } from "../../shared/contracts/desktopBridge/channels";
import type { DesktopHostBridge } from "../../shared/contracts/desktopBridge/desktopBridge";

/** Main-process implementation of every renderer-facing host method; sync or async results are both accepted. */
export type DesktopHostHandlers = {
  [Method in keyof DesktopHostBridge]: (
    ...args: Parameters<DesktopHostBridge[Method]>
  ) => ReturnType<DesktopHostBridge[Method]> | Awaited<ReturnType<DesktopHostBridge[Method]>>;
};

/** Registers one `ipcMain.handle` per host channel, forwarding the renderer arguments unchanged. */
export function registerHostIpc(handlers: DesktopHostHandlers): void {
  for (const method of Object.keys(desktopHostChannels) as Array<keyof DesktopHostBridge>) {
    const handler = handlers[method] as (...args: unknown[]) => unknown;
    ipcMain.handle(desktopHostChannels[method], (_event, ...args: unknown[]) => handler(...args));
  }
}
