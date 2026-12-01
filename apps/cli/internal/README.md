# internal — CLI daemon package map

Every package has one role. `node/` and `platform/` group packages and
contain no Go files of their own.

## Dependency contract

Higher layers may import lower ones, never the reverse:

```text
cmd            CLI commands; use daemonctl for control and daemon.Run for the foreground process
daemonctl      daemon process control and discovery
daemonclient   CLI JSON-RPC client
daemon/runtime shared state, lock, and log paths
daemon         process host and composition root
services       RPC registration and application logic in feature packages
node/*         services that have not moved yet
rpc            JSON-RPC transport: protocol, server, router, handlers
cloudapi       cloud HTTP API client
domain owners  workspace, agent, memory, localtask, scheduledjob, tokenusage
capabilities   files, git, terminal
events         application event hub
platform/*     config, shell environment, logging, version, lock files
```

Rules on top of the layering:

- Any package can import the shared agent kinds from `agent/kind`.
- Adapters use domain vocabulary, never `workspace/application` orchestration.
- `daemon` supplies stores, clients, and other dependencies to services.
- Domain owners may use each other and capabilities (for example `tokenusage`
  reads `workspace/instance`).

During the CLI package moves, automated checks for package dependencies are
paused. The other lint checks still run. After the packages reach their final
layout, `depguard` will check imports against the new rules.

## Packages

| Package | Role | Owns |
|---|---|---|
| `cmd`, `cmd/output` | CLI | Cobra commands; output formatting and exit codes |
| `daemon` | Host and composition | Service setup, process lifecycle, HTTP serving, `daemon.ping`, and `frontendEvents.stream` |
| `daemon/runtime` | Shared | State file format, profile lock, and default log paths |
| `daemonctl` | CLI | Background process control and discovery through state and health checks |
| `daemonclient` | CLI | JSON-RPC calls and notifications over WebSocket |
| `rpc` | Transport | JSON-RPC/WebSocket server, router, namespace handlers, wire error codes and `MapRPCError` |
| `workspace/service` | Application | `workspace.*`, `file.*`, `git.*`: workspace lifecycle, health, hydrate, watchers |
| `agent/pi/chat` | Application | `pi.*`, `skill.*`, `customize.*`: pi sessions, task runs, provider auth |
| `node/terminal` | Application | `terminal.*` and binary terminal frames |
| `project` | Application | `project.*` |
| `analytics` | Application | `overview.*`: per-device usage analytics |
| `clitools` | Application | `cliTools.*`: detects, installs, and uninstalls CLI tools |
| `preferences` | Application | `preferences.*`: reads and writes JSON preferences |
| `preferences/store` | Storage | SQLite preferences |
| `agent/hook` | Application | Agent hook HTTP ingress (pi notify bridge) |
| `desktopcontext` | Application | `context.*`: active project, workspace, file, and organization |
| `workspace` | Domain | Workspace types and rules; `application/` (create and close orchestration), `instance/` (open-workspace registry), `pr/` (PR observation), `watchers/` (filesystem watching), `worktree/` (git worktree provisioning) |
| `agent` | Domain | `command/`, `setup/` (managed environment and hooks), `catalog/` (model lists, CLI detection and install), `kind/` (agent kind constants) |
| `agent/catalog` | Application | `agent.listModels` and detection and installation of agent CLIs |
| `agent/env` | Domain | Environment rules for managed child processes. The daemon supplies these rules to `terminal`. |
| `agent/run` | Domain | Runs one agent prompt and captures output for jobs, memory, and persona |
| `agent/transcript` | Domain | Reads local OpenCode, Claude, and Pi conversation text |
| `agent/pi/home` | Domain | Managed pi paths and credentials |
| `agent/pi/chat/session` | Domain | Pi chat session registry |
| `agent/pi/chat/process` | Domain | Pi chat subprocesses and session history |
| `memory` | Domain | Memory file index, session summarizer, persona, and `memory.*` configuration RPCs |
| `localtask` | Feature | Local task lifecycle, key allocation rules, and `localTask.*` RPC methods |
| `localtask/store` | Storage | SQLite task records and key counters, plus the task template file |
| `scheduledjob` | Feature | Cron schedules, scheduler, job and run lifecycle, and `scheduledJob.*` RPC methods |
| `scheduledjob/store` | Storage | SQLite scheduled jobs and their runs |
| `tokenusage` | Domain | Hourly usage types and collector contract; `service/` runs scans, syncs usage, and tracks agents per workspace; `store/` persists hourly rows |
| `files`, `git`, `terminal` | Capability | Standalone local file, git and terminal services; `git/exec` runs git |
| `events` | Infrastructure | Event hub (package name `eventbus`) for frontend events |
| `account` | Feature | Login state, token storage and refresh, user ID backfill, and authentication RPC |
| `account/login` | Feature | Browser OAuth flow |
| `cloudapi` | Infrastructure | Cloud API client and DTOs |
| `platform/sqlite` | Platform | `yishan.db` stores, embedded migrations, row conversion |
| `rpc/relay` | Transport | Relay envelopes and relay client |
| `platform/config` | Platform | Profiles, credential and settings files, account data dir |
| `platform/shellenv` | Platform | Login shell environment and managed runtime env |
| `platform/logging` | Platform | Log files |
| `platform/version` | Platform | Build version |
| `selfupdate` | Feature | CLI release lookup and binary replacement |
| `platform/lockfile` | Platform | Advisory inter-process lock file |

## Errors

- `apperror.Error` carries a category and a message without a transport code.
- Local task sentinel errors retain their identity for `errors.Is` and keep
  wrapper text in RPC responses.
- `rpc.MapRPCError` maps application categories to JSON-RPC numeric codes.
  Some handlers still build wire errors directly with `rpc.NewRPCError`.
  `cmd/output` owns process exit codes.

## Checks

Run from `apps/cli`:

```bash
go vet ./...
go test ./...
go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.15.0 run ./...
```

The linter only sees files built for the current GOOS. Before deleting code it
reports as unused, also run it with `GOOS=linux` and `GOOS=windows` (and
`CGO_ENABLED=0`): some helpers are only used by `!darwin` files.

## Tests

- Unit test file = production file stem; use-case test = use-case name
  (`create_test.go`); shared helpers = `test_support_test.go`.
- No test file over 500 lines; split by behavior.
