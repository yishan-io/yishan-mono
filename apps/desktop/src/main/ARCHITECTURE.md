# Desktop Main-Process Architecture

## Layout

```
main.ts                   entry: Chromium switches, privileged schemes, startApp()
app.ts                    DesktopApp: startup order, quit flow, shutdown()
hostApi.ts                every renderer-facing host method + ipcMain registration
preload.ts                window.__YISHAN__, derived from the channel table
window.ts                 MainWindow: BrowserWindow, input routing, dialogs, host events
menu.ts                   native macOS menu
permissions.ts            Chromium permission policy
workspaceFileProtocol.ts  yishan-file:// workspace file serving
browserHistory.ts         account-scoped in-app browser history
env.ts / process.ts       dev-mode flag / the only spawn wrapper
daemon/                   Daemon lifecycle, CLI invocation, endpoint, health, dev child, logs, settings
updates/                  Updater, electron-updater polling, same-day dismissal
notifications/            native notifications, sound playback
os/                       clipboard file paths, external apps and URLs, file operations
```

Naming rules: a file name does not repeat its folder; name things by what they do, not Manager/Host/Runtime/Service; one-file folders are flattened.

## Startup and quit

`DesktopApp.start()` reads top to bottom: app ready → file protocol, permission policy, app name, daemon settings → host API → window → menu → update checks → lifecycle handlers → daemon start in the background. The window does not wait for the daemon: the renderer gets the WebSocket URL from `getDaemonInfo`, which waits for the in-flight start. A failed daemon start shows an error box and exits.

Quitting asks for confirmation, then `shutdown()` prunes browser history and stops the daemon in development or when the user opted in. Installing an update runs the same `shutdown()` before `quitAndInstall`.

## Host API

`shared/contracts/desktopBridge/channels.ts` owns every `desktop:host/*` and `desktop:rpc/event` wire string; each host channel key equals a `DesktopHostBridge` method name, and the table is type-checked against that contract. `preload.ts` makes every host method invoke its channel with the arguments unchanged. `createHostApi()` returns a `HostApi` object typed against the contract, so a missing method or a contract mismatch is a compile error. Methods decode input and call one capability; they hold no state.

## Daemon and login

`daemon/daemon.ts` (`Daemon`) is the only daemon lifecycle owner: start (CLI `daemon start`, or the dev foreground child in `devProcess.ts`), stop, restart, info. `daemon/cli.ts` resolves the yishan CLI and its `--profile` flag; `endpoint.ts` resolves profile paths, URLs, and the active account; `health.ts` polls health.

The daemon owns the browser login (`app.startLogin` / `app.finishLogin`). The renderer opens the authorization URL with `openExternalUrl`, calls `focusMainWindow` when it completes, and restarts the daemon only when the account that owns its open data changed. Main has no auth code and registers no URL protocol.
