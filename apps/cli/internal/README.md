# internal — CLI daemon package map

Every package has one role. `node/` and `platform/` group packages and
contain no Go files of their own.

## Dependency contract

Higher layers may import lower ones, never the reverse:

```text
cmd            CLI commands; talk to the daemon over RPC
daemonctl      daemon process control and RPC client
daemon/runtime shared state, lock, and log paths
daemon         process host: lock, state file, HTTP serving
app            composition root: builds and wires everything below
node/*         application services, one per RPC namespace group
rpc            JSON-RPC transport: protocol, server, router, handlers
cloudapi       cloud HTTP API client
domain owners  workspace, agent, memory, localtask, scheduledjob, tokenusage
capabilities   files, git, terminal
events         application event hub
platform/*     config, shell environment, logging, version, lock files
```

Rules on top of the layering:

- `agent/kind` and `node/id` are shared vocabulary that any package may import.
- Adapters use domain vocabulary, never `workspace/application` orchestration.
- `node/*` services do not import each other or adapters; `app` injects stores,
  clients and collaborators.
- Domain owners may use each other and capabilities (for example `tokenusage`
  reads `workspace/instance`).

During the CLI package moves, automated checks for package dependencies are
paused. The other lint checks still run. After the packages reach their final
layout, `depguard` will check imports against the new rules.

## Packages

| Package | Role | Owns |
|---|---|---|
| `cmd`, `cmd/output` | CLI | Cobra commands; output formatting and exit codes |
| `daemon` | Host | Process lifecycle, HTTP serving, and user ID backfill |
| `daemon/runtime` | Shared | State file format, profile lock, and default log paths |
| `daemonctl` | CLI | Background process control, health checks, and JSON-RPC client |
| `app` | Composition | Service graph, background loops, startup and shutdown |
| `rpc` | Transport | JSON-RPC/WebSocket server, router, namespace handlers, wire error codes and `MapRPCError` |
| `node/workspace` | Application | `workspace.*`, `file.*`, `git.*`: workspace lifecycle, health, hydrate, watchers |
| `node/agent` | Application | `pi.*`, `skill.*`, `customize.*`: pi sessions, task runs, provider auth |
| `node/terminal` | Application | `terminal.*` and binary terminal frames |
| `node/project` | Application | `project.*` |
| `node/localtask` | Application | `localTask.*` |
| `node/scheduledjob` | Application | `scheduledJob.*` |
| `node/overview` | Application | `overview.*`: per-device usage analytics |
| `node/system` | Application | `system.*`, `memory.*`, `context.*`, token usage; local scheduler; memory summarizer runner |
| `node/hook` | Application | Agent hook HTTP ingress (pi notify bridge), usage tracker |
| `node/context` | Application | Desktop context store (active project, workspace, file, org) |
| `node/id` | Vocabulary | This daemon's node id |
| `workspace` | Domain | Workspace types and rules; `application/` (create and close orchestration), `instance/` (open-workspace registry), `pr/` (PR observation), `watchers/` (filesystem watching), `worktree/` (git worktree provisioning) |
| `agent` | Domain | `command/`, `setup/` (managed environment and hooks), `catalog/` (model lists, CLI detection and install), `kind/` (agent kind constants) |
| `agent/pi/home` | Domain | Managed pi paths and credentials |
| `agent/pi/chat/session` | Domain | Pi chat session registry |
| `agent/pi/chat/process` | Domain | Pi chat subprocesses and session history |
| `memory` | Domain | Memory file index, session summarizer, persona |
| `localtask` | Domain | Local task lifecycle and persistence contract |
| `scheduledjob` | Domain | Cron schedules, job and run records |
| `tokenusage` | Domain | Facade; `record/`, `scanner/`, `ingestion/`, `attribution/`, `pricing/`, `repository/`, `collection/` |
| `files`, `git`, `terminal` | Capability | Standalone local file, git and terminal services; `git/exec` runs git |
| `events` | Infrastructure | Event hub (package name `eventbus`) for frontend events |
| `cloudapi` | Infrastructure | Cloud API client and DTOs; `session/` (auth state, token refresh), `login/` (OAuth browser flow) |
| `platform/sqlite` | Platform | `yishan.db` stores, embedded migrations, row conversion |
| `rpc/relay` | Transport | Relay envelopes and relay client |
| `platform/config` | Platform | Profiles, credential and settings files, account data dir |
| `platform/shellenv` | Platform | Login shell environment and managed runtime env |
| `platform/logging` | Platform | Log files |
| `platform/version` | Platform | Build version |
| `selfupdate` | Feature | CLI release lookup and binary replacement |
| `platform/lockfile` | Platform | Advisory inter-process lock file |

## Errors

- Domain and capability owners return their own typed errors
  (`workspace.Error`, `files.Error`, `git.Error`, `worktree.Error`,
  `terminal.Error`).
- `rpc` owns the JSON-RPC numeric codes; `rpc.MapRPCError` maps domain errors
  to them. `cmd/output` owns process exit codes.
- Known gap: some node services still return `rpc.NewRPCError` directly, and
  the five domain error types are near-duplicates (cleanup inventory, decision
  3).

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
