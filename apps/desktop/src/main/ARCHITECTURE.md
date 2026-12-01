# Desktop Main-Process Architecture

`DesktopApplication` is the Electron composition root. It creates the long-lived owners (main window, daemon, updates, notifications), wires lifecycle callbacks, and builds the host handler table.

## Host bridge and IPC

`shared/contracts/desktopBridge/channels.ts` owns every `desktop:host/*` and `desktop:rpc/event` wire string; each host channel key equals a `DesktopHostBridge` method name, and the table is type-checked against that contract.

- `preload.ts` derives `window.__YISHAN__.host` from the channel table: every method invokes its channel with the arguments unchanged.
- `ipc/hostIpc.ts` registers one `ipcMain.handle` per channel. `DesktopApplication.createHostHandlers()` supplies a `DesktopHostHandlers` object, so a missing handler or a contract mismatch is a compile error.

Handlers decode input and call one capability function; they do not hold state.

## Capabilities

- `window/` — main `BrowserWindow`, input routing, folder picker.
- `files/`, `clipboard/`, `external-app/` — named OS interactions.
- `browser/browserHistory.ts` — account-scoped history; flushed during exit.
- `notifications/` — native notifications, sound preview (`notificationSound.ts`), microphone permission.
- `updates/updateRuntime.ts` — update state, check/download/install; awaits `lifecycle/restartPreparation.ts` before `quitAndInstall`.
- `auth/cliAuth.ts` — `yishan whoami` / `yishan login` against the active profile.

## Processes

`runtime/process.ts` is the only `spawn` wrapper: `runCommand` (captured output, optional timeout, never rejects) and `terminateChildProcess` (SIGTERM, then SIGKILL). `cli/cliInvocation.ts` resolves the yishan CLI executable and adds `--profile`; auth and daemon both run the CLI through it.

## Lifecycle and daemon

`lifecycle/appLifecycle.ts` owns Electron lifecycle wiring. `lifecycle/restartPreparation.ts` marks quit intent, flushes history, and conditionally stops the daemon; cleanup failures are logged and tolerated.

`DaemonManager` is the only daemon lifecycle coordinator. `daemonEndpoint.ts` resolves profile paths, endpoints, and the active account id; `daemonHealthCheck.ts` owns retry and health interpretation; `daemonDevProcess.ts` owns the development foreground child. `DaemonHost` exposes renderer-facing daemon operations (info, restart, logs, quit-on-exit preference).
