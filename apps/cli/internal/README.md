# CLI daemon package map

The CLI lives in `apps/cli/cmd`. The daemon and its services live in
`apps/cli/internal`. Feature packages own their application logic and storage.
`daemon` builds the services, connects them, and runs them.

## Dependency rules

- CLI commands use `daemonctl` for process control and discovery. They use
  `daemonclient` for RPC. The foreground daemon command calls `daemon.Run`.
  Commands that already work without a daemon keep their direct imports.
- Feature packages register their methods with `rpc`. The transport does not
  import feature or capability packages. `tools/tsgen` uses the daemon's typed
  method table to generate the Desktop contract.
- `daemon` supplies stores, clients, and callbacks. A service that needs
  another feature uses its types or a small interface rather than taking over
  its application logic or storage.
- `files`, `git`, and `terminal` provide local capabilities. Workspace code
  supplies the context link listing hook and terminal workspace lookup.
- Feature stores own their SQL. `analytics/store` can read across feature
  tables for reports. `project/store` can update project and workspace rows in
  one transaction. `platform/sqlite` opens databases and runs the shared
  migrations.

`depguard` checks imports using `apps/cli/.golangci.yml`. The configuration
lists the existing direct CLI imports and the database-opening exceptions.
Only the owning feature and daemon composition can import its `service` and
`store` packages from `internal`. Tests can import fixtures across these
boundaries. The PiG rule also applies to tests and restricts PiG to
`internal/nativeagent`.

## Process and transport

| Package | Owns |
|---|---|
| `cmd`, `cmd/output` | Cobra commands, output formatting, and exit codes |
| `daemon` | Service wiring in `wire_*.go`, ordered startup and shutdown, HTTP serving, `daemon.ping`, and `events.frontendStream` |
| `daemon/runtime` | State file format, profile lock, and default log paths |
| `daemonctl` | Background daemon control and discovery through the state file and health checks |
| `daemonclient` | JSON-RPC calls and notifications over WebSocket |
| `rpc` | JSON-RPC protocol, WebSocket server, typed method registration, binary frame transport, and wire error mapping |
| `rpc/relay` | Relay client and envelope handling |
| `events` | Event hub for frontend and internal subscribers |
| `apperror` | Shared application error categories |

## Features and storage

| Package | Owns |
|---|---|
| `workspace` | Workspace types, records, and state rules |
| `workspace/service` | `workspace.*`, `file.*`, and `git.*` RPCs. Workspace creation, closing, recovery, and health checks |
| `workspace/store` | SQLite workspace records, PR history, and pending close retries |
| `workspace/contextlink`, `workspace/hooks` | Context links, context identity, Git excludes, and setup and post-close scripts |
| `workspace/instance`, `workspace/pr`, `workspace/watchers`, `workspace/worktree` | Open workspace registry, PR tracking, filesystem watching, and Git worktrees. `watchers/fswatch` provides the watcher backend |
| `project`, `project/store` | Projects, primary workspace transactions, and SQLite project records |
| `localtask`, `localtask/store` | Local task lifecycle, workspace links, SQLite records and key counters, and task templates |
| `scheduledjob`, `scheduledjob/store` | Cron scheduling, job runs, and SQLite job and run records |
| `memory` | Memory service and configuration RPCs. `file`, `index`, `summarize`, and `persona` handle file access, indexing, summaries, and persona extraction |
| `tokenusage` | Hourly usage types. `pricing`, `scanner`, `service`, and `store` handle costs, transcript scans, collection and upload, and SQLite persistence |
| `analytics`, `analytics/store` | `overview.*` RPCs and read-only SQLite reports |
| `preferences`, `preferences/store` | `preferences.*` RPCs and SQLite preferences |
| `desktopcontext` | Active project, workspace, file, and organization |
| `account`, `account/login` | Login and session state, token storage and refresh, authentication RPCs, and browser OAuth |
| `clitools`, `selfupdate` | CLI tool management and CLI binary updates |

## Agents, capabilities, and platform

| Package | Owns |
|---|---|
| `agent/pi/chat` | Pi chat RPCs and workspace task runs. `process` runs Pi subprocesses and reads session history. `session` tracks live sessions |
| `agent/pi/home` | Managed Pi paths, credentials, skills, agent definitions, extensions, and tool catalog. Registers provider, `skill.*`, and `customize.*` RPCs |
| `agent/catalog` | Model lists. `detect` and `install` find and install agent CLIs |
| `agent/command`, `agent/env`, `agent/kind` | Agent command construction, managed child environments, and shared agent kind constants |
| `agent/run`, `agent/transcript` | Single-prompt execution and local transcript readers |
| `agent/setup`, `agent/setup/hooks`, `agent/hook` | Managed integrations, hook rules, and daemon HTTP hook ingress |
| `files`, `git`, `git/exec` | Local file operations and Git commands |
| `terminal` | `terminal.*`, PTY sessions, and terminal binary I/O |
| `cloudapi` | Cloud HTTP API client and its data types |
| `platform/sqlite` | Database opening and embedded migrations |
| `platform/config`, `platform/lockfile`, `platform/logging`, `platform/shellenv`, `platform/version` | Profiles and paths, inter-process locks, log files, login shell environment, and build version |

## Errors

Use `apperror.Error` for application errors. `rpc.MapRPCError` maps application
categories to JSON-RPC numeric codes. `cmd/output` owns process exit codes.
Use `errors.Is` for sentinel errors and `%w` to preserve them when adding context.

## Checks

Run from `apps/cli`:

```bash
go vet ./...
go test ./...
go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.15.0 run ./...
```

The linter checks files for the selected `GOOS`. Before deleting a helper that
lint reports as unused, check Linux and Windows with `CGO_ENABLED=0` as well.

Name unit tests after the production file. Name use-case tests after the use
case, such as `create_test.go`. Put shared helpers in `test_support_test.go`.
Split test files by behavior before they exceed 500 lines.
