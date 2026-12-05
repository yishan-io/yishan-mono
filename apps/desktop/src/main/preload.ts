import { contextBridge, ipcRenderer, webUtils } from "electron";
import { desktopHostChannels, desktopHostEventChannels } from "../shared/contracts/desktopBridge/channels";
import { contextLinkFromArgv } from "../shared/contracts/desktopBridge/contextLink";
import type { DesktopBridge, DesktopHostBridge } from "../shared/contracts/desktopBridge/desktopBridge";
import type { HostEventEnvelope } from "../shared/contracts/hostEvents";

/** Every host method invokes the channel of the same area and name, passing its arguments through. */
const host = Object.fromEntries(
  Object.entries(desktopHostChannels).map(([area, methods]) => [
    area,
    Object.fromEntries(
      Object.entries(methods).map(([method, channel]) => [
        method,
        (...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
      ]),
    ),
  ]),
) as DesktopHostBridge;

const bridge: DesktopBridge = {
  host,
  events: {
    subscribe: (listener: (envelope: HostEventEnvelope) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, envelope: HostEventEnvelope) => {
        listener(envelope);
      };
      ipcRenderer.on(desktopHostEventChannels.event, handler);
      return () => {
        ipcRenderer.removeListener(desktopHostEventChannels.event, handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld("desktop", {
  platform: process.platform,
  contextLinkName: contextLinkFromArgv(process.argv),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
});
contextBridge.exposeInMainWorld("__YISHAN__", bridge);
