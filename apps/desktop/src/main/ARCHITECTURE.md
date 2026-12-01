# Desktop Main-Process Architecture

## Layout

```
main.ts         entry: Chromium switches, privileged schemes, startApp()
app.ts          DesktopApp: startup order, quit flow, shutdown()
hostApi.ts      every renderer-facing host method + ipcMain registration
preload.ts      window.__YISHAN__, derived from the channel table
ui/             MainWindow (BrowserWindow, input routing, dialogs, host events), native menu
browser/        Chromium permission policy, yishan-file:// protocol, in-app browser history
daemon/         Daemon lifecycle, CLI invocation, endpoint, health, dev child, logs, settings
updates/        Updater, electron-updater polling, same-day dismissal
notifications/  native notifications, sound playback
os/             clipboard file paths, external apps and URLs, file operations, spawn, dev-mode flag
```

Naming rules: only entry and wiring files live at the top level; everything else sits in a folder for its area. A file name does not repeat its folder. Name things by what they do, not Manager/Host/Runtime/Service. Do not create a folder for a single file that has no related files.

## Startup and quit

`DesktopApp.start()` reads top to bottom: app ready → file protocol, permission policy, app name, daemon settings → host API → window → menu → update checks → lifecycle handlers → daemon start in the background. The window does not wait for the daemon: the renderer gets the WebSocket URL from `getDaemonInfo`, which waits for the in-flight start. A failed daemon start shows an error box and exits.

Quitting asks for confirmation, then `shutdown()` prunes browser history and stops the daemon in development or when the user opted in. Installing an update runs the same `shutdown()` before `quitAndInstall`.

## Host API

`shared/contracts/desktopBridge/channels.ts` owns every `desktop:host/*` and `desktop:rpc/event` wire string; each host channel key equals a `DesktopHostBridge` method name, and the table is type-checked against that contract. `preload.ts` makes every host method invoke its channel with the arguments unchanged. `createHostApi()` returns a `HostApi` object typed against the contract, so a missing method or a contract mismatch is a compile error. Methods decode input and call one capability; they hold no state.

## Daemon and login

`daemon/daemon.ts` (`Daemon`) is the only daemon lifecycle owner: start (CLI `daemon start`, or the dev foreground child in `devProcess.ts`), stop, restart, info. `daemon/cli.ts` resolves the yishan CLI and its `--profile` flag; `endpoint.ts` resolves profile paths, URLs, and the active account; `health.ts` polls health.

The daemon owns the browser login (`app.startLogin` / `app.finishLogin`). The renderer opens the authorization URL with `openExternalUrl`, calls `focusMainWindow` when it completes, and restarts the daemon only when the account that owns its open data changed. Main has no auth code and registers no URL protocol.
