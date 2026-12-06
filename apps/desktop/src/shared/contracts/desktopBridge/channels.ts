import type { DesktopHostBridge } from "./desktopBridge";

export const desktopHostEventChannels = {
  event: "desktop:rpc/event",
} as const;

/** One wire channel per host method, `desktop:host/<area>.<method>`; checked against DesktopHostBridge. */
export const desktopHostChannels = {
  app: {
    getVersion: "desktop:host/app.getVersion",
  },
  window: {
    pickFolder: "desktop:host/window.pickFolder",
    isFullscreen: "desktop:host/window.isFullscreen",
    focus: "desktop:host/window.focus",
  },
  apps: {
    list: "desktop:host/apps.list",
    openEntry: "desktop:host/apps.openEntry",
    openUrl: "desktop:host/apps.openUrl",
  },
  clipboard: {
    readFiles: "desktop:host/clipboard.readFiles",
    writeText: "desktop:host/clipboard.writeText",
  },
  files: {
    realPath: "desktop:host/files.realPath",
    copy: "desktop:host/files.copy",
    writeBase64: "desktop:host/files.writeBase64",
  },
  history: {
    load: "desktop:host/history.load",
    append: "desktop:host/history.append",
  },
  devtools: {
    console: "desktop:host/devtools.console",
    network: "desktop:host/devtools.network",
    responseBody: "desktop:host/devtools.responseBody",
    snapshot: "desktop:host/devtools.snapshot",
    screenshot: "desktop:host/devtools.screenshot",
    evaluate: "desktop:host/devtools.evaluate",
    click: "desktop:host/devtools.click",
    type: "desktop:host/devtools.type",
  },
  notifications: {
    show: "desktop:host/notifications.show",
    playSound: "desktop:host/notifications.playSound",
    requestMicrophone: "desktop:host/notifications.requestMicrophone",
  },
  updates: {
    getPending: "desktop:host/updates.getPending",
    dismiss: "desktop:host/updates.dismiss",
    check: "desktop:host/updates.check",
    download: "desktop:host/updates.download",
    install: "desktop:host/updates.install",
  },
  daemon: {
    getInfo: "desktop:host/daemon.getInfo",
    restart: "desktop:host/daemon.restart",
    readLog: "desktop:host/daemon.readLog",
    getStopOnQuit: "desktop:host/daemon.getStopOnQuit",
    setStopOnQuit: "desktop:host/daemon.setStopOnQuit",
  },
} as const satisfies { [Area in keyof DesktopHostBridge]: Record<keyof DesktopHostBridge[Area], string> };
