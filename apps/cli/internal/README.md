# CLI daemon package map

The CLI lives in `apps/cli/cmd`. The daemon and its services live in
`apps/cli/internal`. Feature packages own their application logic and storage.
`daemon` hosts the process and `daemon/app` builds the services, connects them,
and runs them.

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

## Composition layers

`daemon/app` builds the component graph in five layers. Each layer depends only on
the layers above it in this table. Directories stay organized by feature; a
feature's subpackages fall into different layers.

| Layer | Rule | Packages |
|---|---|---|
| stores | SQLite adapters. Depend only on `*sql.DB` | `<feature>/store` |
| infra | Technical capabilities. Know no feature types, register no RPC methods, hold no caches for a feature, depend only on config | `eventbus`, `files`, `files/watch`, `git`, `github`, the `terminal` PTY manager, `agent/pi/chat/process` |
| state | Shared runtime state of a feature and the background components that follow it. Register no RPC methods | `workspace/instance`, `workspace/pr` |
| services | Use cases. Register RPC methods | feature root packages, `<feature>/service`, `terminal.Service`, `agent/catalog` |
| transport | Entry points | `rpc`, `rpc/relay`, `agent/hook` ingress |

File changes flow from `files/watch` to typed listeners registered in build
order: the `files` cache first, then the PR tracker, the frontend publisher,
and memory indexing. That chain does not go through the event bus; only the
frontend publisher sends to it.

Two packages carry events, and they are not alike:

- `eventbus` is in memory and lossy. It pushes live changes
  (`agent.run.changed`, `automation.changed`, …) to the desktop, the phone and
  a few daemon components. Each subscriber has a 128-event buffer; when it is
  full, the event is dropped with a warning.
- `eventhub` is persistent. It stores events, rules and runs in SQLite and
  starts the automations whose rules match.

Each component registers its start and stop steps with the daemon lifecycle
where it is built. Start runs in build order after persisted workspaces are
restored; stop runs in reverse build order, and the database closes last.

## Process and transport

| Package | Owns |
|---|---|
| `cmd`, `cmd/output` | Cobra commands, output formatting, and exit codes |
| `daemon` | The daemon process: running-daemon check, listener, node ID, account database, account log switch, HTTP serving, and signal shutdown (`run.go`, `bootstrap.go`, `serve.go`) |
| `daemon/app` | Layered composition (`stores.go`, `infra.go`, `state.go`, `services.go`, `transport.go`), the lifecycle that starts and stops components, `MethodTable`, the RPC handler, `daemon.ping`, and `events.frontendStream` |
| `daemon/runtime` | State file format, daemon lock, and default log paths |
| `daemonctl` | Background daemon control and discovery through the state file and health checks |
| `daemonclient` | JSON-RPC calls and notifications over WebSocket |
| `rpc` | JSON-RPC protocol, WebSocket server, typed method registration, binary frame transport, and wire error mapping |
| `rpc/relay` | Relay client and envelope handling, forwarded webhook events (handed to an injected handler and acked), and the HTTP call for a webhook's secret |
| `eventbus` | In-memory, lossy publish/subscribe bus for live updates to clients and daemon components, and its topic names. Not `eventhub`, which stores events and runs automations |
| `apperror` | Shared application error categories |

## Features and storage

| Package | Owns |
|---|---|
| `workspace` | Workspace types, records, and state rules |
| `workspace/service` | `workspace.*`, `file.*`, and `git.*` RPCs. Workspace creation, closing, recovery, and health checks |
| `workspace/store` | SQLite workspace records, PR history, and pending close retries |
| `workspace/contextlink`, `workspace/hooks` | Context links, context identity, Git excludes, and setup and post-close scripts |
| `workspace/instance`, `workspace/pr`, `workspace/worktree` | Open workspace registry, PR tracking, and Git worktrees |
| `project`, `project/store` | Projects, primary workspace transactions, and SQLite project records |
| `localtask`, `localtask/store` | Local task lifecycle, workspace links, task templates (`task-templates.json` with an embedded built-in), SQLite records, and key counters |
| `eventhub` | The local event hub, infrastructure only: sources ingest events, rules match them, and every rule run lands in one run log, with the policies (dedupe, filters, rule switch, skip while running, skip own work) applied at ingest. `store` keeps rules, events, runs and source cursors in SQLite. It knows no concrete source or action |
| `automation` | `automation.*` RPCs: Automations as rules of the event hub, in the wire shape the desktop, CLI and MCP tools use. `sources/schedule` is the cron clock with its catch-up rule; `sources/webhook` serves `webhook.*` RPCs, keeps this machine's webhooks and their secrets (`store`), and verifies the requests the relay forwards; `sources/github` serves `githubHook.*` RPCs, installs a webhook per ticked repository with the user's gh, maps its deliveries to `github.*` events, drops senders outside the allowlist, and asks GitHub for the deliveries missed while offline; `sources/forwarded` is what both share: the request, its signature check and its outcome; `actions/runagent` and `actions/delegation` are the actions; `template` renders an action's prompt, filling `{{event.x}}` from the event |
| `memory` | Memory service and configuration RPCs. `entry` owns the entry file format (one fact per Markdown file) and the generated `INDEX.md`; `index` is the rebuildable search index; `store` keeps the change history used for undo; `legacy` reads the 0.27 `MEMORY.md` and `PERSONA.md` for the one-time migration; `file` reads context files |
| `tokenusage` | Hourly usage types. `pricing`, `scanner`, `collect`, and `store` handle costs, transcript scans, the background collector (`tokenusage.Collector`), and SQLite persistence |
| `subscriptionusage` | `subscriptionUsage.*` RPCs: the newest Claude and Codex subscription usage snapshots, merged from every source, kept in a cache file, and polled when stale. `claude` reads Claude Code's status line feed, its chats after each turn (`get_usage`) and `/usage` (and serves `yishan claude-statusline`); `codex` reads the Yishan agent's replies (the `codex.rate_limits` stream event, or response headers over SSE) and ChatGPT's usage endpoint with the agent's own sign-in |
| `analytics`, `analytics/store` | `overview.*` RPCs and read-only SQLite reports |
| `preferences`, `preferences/store` | `preferences.*` RPCs and SQLite preferences |
| `browser` | `browser.*` RPCs: agents' requests for the desktop app's browser tabs, sent to the connection that attached as browser host and matched with its answers; `browser.call` runs one for `yishan mcp` |
| `account`, `account/login` | Login and session state, token storage and refresh, authentication RPCs, and browser OAuth |
| `computeruse`, `computeruse/ocu` | `computerUse.*` RPCs, the computer use setting (`user` preference `agent.computerUse`) and the built-in `open-computer-use` MCP server the Yishan agent gets while it is on. `ocu` installs the pinned open-computer-use release (download, sha256, extract under `<home>/tools/open-computer-use/<version>`) and runs its `doctor` and permission onboarding |
| `sandbox`, `sandbox/netproxy`, `sandbox/store` | `sandbox.*` RPCs, where agents may write and which domains they reach, each with its own mode (macOS only, against mistakes, not a security boundary). Reads the user's policy (preference `agent.sandbox`, global and per project), wraps a command in `sandbox-exec`, and records the writes outside from the system log in SQLite. `netproxy` is the proxy on 127.0.0.1 that a limited or recorded process is pointed at: credentials per chat or run, a policy check per connection, and the user's own proxy behind it. It knows no agent: `daemon/app/claude_sandbox.go` passes what Claude Code needs |
| `clitools`, `selfupdate` | CLI tool management (`detect` finds agent CLIs and `gh`, `install` installs pi and yishan) and CLI binary updates |

## Agents, capabilities, and platform

| Package | Owns |
|---|---|
| `nativeagent` | The Yishan agent ("ys") on the PiG SDK, run in the daemon process with its files in `~/.yishan/agent`. `session`, `conversation`, `provider`, `resource`, `history`, `credential`, `prompt`, `role` (subagent roles), `delegation` (subagent runs), `ui`, `ext` and `mcpclient` (which MCP servers a session uses) hold the agent itself; only this tree imports PiG. `service` serves `agentSession.*`; `store` keeps sealed provider credentials in SQLite. It will replace `agent/pi/chat` |
| `agent/pi/chat` | Pi chat RPCs and workspace task runs. `process` runs Pi subprocesses and reads session history. `session` tracks live sessions |
| `agent/pi/home` | Managed Pi paths, credentials, skills, agent definitions, extensions, and tool catalog. Registers provider, `skill.*`, and `customize.*` RPCs |
| `agent/catalog` | Agent model lists |
| `agent/command`, `agent/env`, `agent/kind` | Agent command construction, managed child environments, and shared agent kind constants |
| `agent/run`, `agent/transcript` | Single-prompt execution and local transcript readers |
| `agent/claudestream` | Claude Code stream-json protocol for Claude mode B. Holds recorded fixtures only for now |
| `agent/sidequestion`, `agent/sidequestion/store` | `sideQuestion.*` RPCs: questions about an agent chat that the chat never learns about, with their follow-ups. It knows no agent: an open chat answers through its `Chats` port (`nativeagent/service`). SQLite items, removed with the workspace's worktree |
| `agent/setup`, `agent/setup/hooks`, `agent/hook` | Managed integrations, hook rules, and daemon HTTP hook ingress |
| `files`, `git`, `git/exec` | Local file operations. `git.Client` runs Git commands without caches; `git.Layout` resolves GitDir and CommonDir and classifies metadata paths |
| `github` | `github.Client`: pull requests through the gh CLI, with a short lookup cache |
| `files/watch` | Recursive filesystem watching with Git-ignore filtering and Git metadata change detection. `fswatch` provides the FSEvents and fsnotify backends |
| `terminal` | `terminal.*`, PTY sessions, and terminal binary I/O |
| `cloudapi` | Cloud HTTP API client and its data types |
| `platform/sqlite` | Database opening and embedded migrations |
| `platform/config`, `platform/lockfile`, `platform/logging`, `platform/shellenv`, `platform/version` | The Yishan home and its paths, inter-process locks, log files, login shell environment, and build version |

## Errors

Use `apperror.Error` for application errors. `rpc.MapError` maps application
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
