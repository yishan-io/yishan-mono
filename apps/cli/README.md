# Yishan CLI

Go-based CLI built with Cobra, Viper, and Zerolog.

## Install

### Homebrew (macOS)

```bash
brew tap yishan-io/tap
brew install yishan
```

### Universal install script (macOS / Linux)

```bash
curl -fsSL https://raw.githubusercontent.com/yishan-io/yishan-mono/main/install.sh | sh
```

Install a specific version:

```bash
curl -fsSL https://raw.githubusercontent.com/yishan-io/yishan-mono/main/install.sh | sh -s -- --version 0.11.1
```

Install and set up as a launch daemon (launchd on macOS, systemd on Linux):

```bash
curl -fsSL https://raw.githubusercontent.com/yishan-io/yishan-mono/main/install.sh | sh -s -- --daemon
```

Custom install directory (default: `/usr/local/bin`):

```bash
curl -fsSL https://raw.githubusercontent.com/yishan-io/yishan-mono/main/install.sh | sh -s -- --bin-dir ~/.local/bin
```

Skip confirmation prompt (for CI/scripts):

```bash
curl -fsSL https://raw.githubusercontent.com/yishan-io/yishan-mono/main/install.sh | sh -s -- --force
```

### From source

```bash
go run .
```

Common development commands via Makefile:

- `make fmt`
- `make test`
- `make build`
- `make run`
- `make daemon`

Run daemon mode:

```bash
go run . daemon --host 127.0.0.1 --port 0 --jwt-secret dev-secret
```

Use `--port 0` to allocate a random free port (default). Runtime daemon address is written to `run/daemon.state.json` in the Yishan home and used by CLI commands.

Daemon lifecycle commands:

- `yishan daemon stop`
- `yishan daemon restart`

JWT auth is enabled for `/ws` by default. Provide the token via:

- `Authorization: Bearer <token>`
- query string `?token=<token>` (or `?access_token=<token>`)

Daemon endpoints:

- WebSocket JSON-RPC: `/ws`
- Health check: `/healthz`

The JSON-RPC methods are listed in the daemon method table (`internal/daemon` `MethodTable`);
`go generate ./tools/tsgen` writes their TypeScript contract to
`apps/desktop/src/shared/contracts/generated/daemon.ts`.

API-backed subcommands:

- `login --provider google|github`
- `logout`
- `health`
- `whoami` (alias: `me`)
- `auth refresh --refresh-token <token>`
- `auth revoke --refresh-token <token>`
- `project list|create`
- `workspace list|get|create|close`

Organization context:

- Commands with `--org-id` fall back to `$YISHAN_ORG_ID`, which Yishan terminals and agent sessions set.
- `workspace create` runs on the local daemon.

Workspace lifecycle examples:

- Create a worktree workspace:
  - `yishan workspace create --project-id <project-id> --branch feature/my-branch --source-branch main --name feature-my-branch`
- Primary workspaces are created when you create a new project.
- Close a workspace by id:
  - `yishan workspace close --project-id <project-id> --workspace-id <workspace-id>`
- Get a workspace by id:
  - `yishan workspace get --project-id <project-id> --workspace-id <workspace-id>`

Terminal subscriptions stream server notifications:

- `workspace.terminal.output`
- `workspace.terminal.exit`

## Environment Variables

The CLI reads env vars with the `YISHAN_` prefix.

- `YISHAN_HOME` (default: `~/.yishan`; must be an absolute path): the Yishan home,
  which holds every file of the CLI and the daemon. The desktop app in development
  mode sets it to `~/.yishan-dev`.

### Local data layout

One Yishan home is one complete environment: the API it signs in to, the daemon,
logs, databases, worktrees, contexts, the Yishan agent and memory. Two homes share
no writable directory. The home is split by what a directory holds, and local
data never depends on the cloud account: signing in, signing out or switching
accounts leaves `data/` as it is.

```
$YISHAN_HOME/                # default ~/.yishan
  data/                      # back this up: local data
    yishan.db                # projects, workspaces, tasks, token usage, agent credentials
    memory/                  # memory.db index, user/ and orgs/<orgId>/ entries
    task-templates.json, browser-history.jsonl
  contexts/                  # back this up: each project's .my-context
  worktrees/ repos/          # managed git worktrees and shared bare clones
  agent/                     # the Yishan agent home
  pi/                        # sessions and auth.json of the pi Yishan used to run, left as is
  cloud/credential.yaml      # optional cloud account: API URL and tokens only
  daemon.id                  # this machine's stable daemon id
  daemon.settings.json       # desktop daemon settings
  run/                       # daemon.state.json, daemon.lock
  logs/daemon.log            # the daemon log
  cache/                     # downloaded again when missing (model pricing)
  bin/ lib/ shell/           # CLI wrappers and shell integration
```

The first daemon command moves an older layout into this one, after stopping a
daemon still running from it: `profiles/default/` from before 0.28, and a home
root with `credential.yaml` and `accounts/<userId>/`. The account's data moves
into `data/`; files the daemon no longer uses, such as old database backups,
stay where they are. With several account directories it stops and asks you to
move the one to keep into `data/` by hand.

- `YISHAN_LOG_LEVEL` (default: `info`)
- `YISHAN_LOG_FORMAT` (default: `pretty`; options: `pretty`, `json`)
- `YISHAN_DAEMON_HOST` (default: `127.0.0.1`)
- `YISHAN_DAEMON_PORT` (default: `0`, random)
- `YISHAN_DAEMON_JWT_SECRET` (required when `YISHAN_DAEMON_JWT_REQUIRED=true`)
- `YISHAN_DAEMON_JWT_ISSUER` (optional)
- `YISHAN_DAEMON_JWT_AUDIENCE` (optional)
- `YISHAN_DAEMON_JWT_REQUIRED` (default: `true`)
- `YISHAN_API_BASE_URL` (default: `https://api.yishan.io`)
- `YISHAN_API_TOKEN` (optional Bearer token for protected API routes)
- `YISHAN_CREDENTIAL_KEY` (where the Yishan agent keeps the key that encrypts its
  provider credentials; options: `keyring`, `file`; default: `keyring` on macOS
  and Windows, `file` on Linux). `file` is `~/.yishan/agent/credentials.key`
  (0600). On Linux the keyring would ask to unlock and wait for an answer, which
  hangs a daemon on a machine nobody is looking at. If the keyring cannot give
  the key, the Yishan agent stays off and says so; set `file` to go on without
  it, and sign in to the providers again, because the credentials the keyring
  key encrypted cannot be read.

You can also set `--log-level` on any command.

## Release

The CLI version is defined in `apps/cli/VERSION`. This is the single source of truth used by local builds, desktop builds, and the install script.

Release with GoReleaser using component-specific tags:

```bash
# 1. Bump the version
echo "0.12.0" > VERSION

# 2. Commit and tag
git add VERSION
git commit -m "chore(cli): bump version to 0.12.0"
git tag cli-v0.12.0
git push origin main --tags
```

The CI workflow (`.github/workflows/cli-goreleaser.yml`) triggers on `cli-v*` tags and:

1. Cross-compiles for darwin/linux/windows on amd64/arm64
2. Creates a GitHub Release with archives and checksums
3. Publishes the Homebrew formula to `yishan-io/homebrew-tap`

- Local dry run: `goreleaser release --snapshot --clean --config .goreleaser.yaml`
- Homebrew formula publishing requires the `HOMEBREW_TAP_GITHUB_TOKEN` repository secret.
