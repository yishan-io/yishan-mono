// Package app builds the component graph for one account (stores, infra,
// state, services, transport) and owns its start and stop order. The daemon
// package hosts it in a process.
package app

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/tokenusage"

	"github.com/rs/zerolog/log"
)

// Config carries the daemon-side inputs Bootstrap needs to build the service
// graph. The database, runtime, and paths are resolved by the daemon process
// layer (account-scoped); Bootstrap composes the services around them.
type Config struct {
	Session     *account.Session
	NodeID      string
	LogFilePath string
	// WSEndpoint is the loopback endpoint injected into managed children.
	WSEndpoint string
	// Database is the local database. The app closes it on Close.
	Database *sql.DB
	// CacheDir holds files that are downloaded again when missing, such as
	// the token-usage pricing catalog.
	CacheDir string
	// DataDir is the local data dir: memory, task templates and the local
	// database live here.
	DataDir string
	// RunDir is the run directory, where the claude wrapper's status line
	// command leaves Claude Code's rate limits. Empty leaves that feed off.
	RunDir string
	// SubscriptionUsagePolling lets the daemon poll Claude Code and ChatGPT
	// for subscription usage. Off keeps only the passive readings, so tests
	// never run claude or reach ChatGPT.
	SubscriptionUsagePolling bool

	// Memory places the memory entry directories. Empty directories leave
	// their scopes off, so compositions that do not set them touch no memory
	// files there.
	Memory MemoryDirs

	// ToolsDir holds external tools downloaded on demand. Empty leaves
	// computer use off.
	ToolsDir string

	// AgentHome is the Yishan agent's home (~/.yishan/agent). Empty leaves the
	// agent off, so compositions that do not set it touch no agent files.
	AgentHome string
	// AgentCredentialImport is the auth.json of the pi Yishan used to manage, whose API keys
	// and sign-ins the agent copies, read-only, while it has no credentials of
	// its own (its first start). Empty imports nothing.
	AgentCredentialImport string
	// AgentModelNetwork lets the agent refresh model catalogs over the network
	// in the background after start-up.
	AgentModelNetwork bool
	// AgentCredentialKeyring keeps the agent's credential encryption key in the
	// operating system's keyring. Off uses a key file in AgentHome only, so
	// tests never touch the user's keyring. The daemon sets it from
	// YISHAN_CREDENTIAL_KEY, by default on macOS and Windows only.
	AgentCredentialKeyring bool

	// TokenUsage overrides the default token-usage collector. Tests inject a
	// fake to record startup/shutdown calls. Nil builds the default collector.
	TokenUsage tokenusage.Collector

	// Relay configures the relay client (connection state owned by
	// internal/relay). Empty URL disables it.
	RelayEnabled bool
	RelayURL     string
	RelayToken   string
}

// App owns the daemon component graph and its start and stop order. The
// graph is built in layers; each layer depends only on the layers before it:
// stores, infra, state, services, transport.
type App struct {
	lc        *lifecycle
	infra     infra
	state     state
	svc       *services
	transport transport
}

// Bootstrap builds the component graph for one account, restores persisted
// workspace state, and starts the background work.
func Bootstrap(cfg Config) (*App, error) {
	app, err := build(cfg)
	if err != nil {
		return nil, err
	}
	if err := app.restore(context.Background()); err != nil {
		_ = app.Close() // release what build created
		return nil, err
	}
	if err := app.lc.Start(); err != nil {
		_ = app.Close() // release what build and start created
		return nil, err
	}
	return app, nil
}

// build constructs every component without starting background work.
func build(cfg Config) (*App, error) {
	lc := &lifecycle{}
	// Registered first, so the database closes after every component.
	lc.OnStop(func() { closeDatabase(cfg.Database) })
	st := newStores(cfg.Database)
	in := newInfra(cfg, lc)
	s := newState(st, in, lc)
	svc, err := newServices(cfg, st, in, s, lc)
	if err != nil {
		lc.Stop()
		return nil, err
	}
	tr := newTransport(cfg, st, in, svc)
	lc.OnStart("GitHub catch-up", tr.GitHubCatchUp.Start)
	lc.OnStop(tr.GitHubCatchUp.Close)
	startPushNotifier(cfg, in, svc, tr.Relay, lc)
	return &App{lc: lc, infra: in, state: s, svc: svc, transport: tr}, nil
}

// restore reopens persisted workspaces, registers Local Task contexts with
// memory, and then watches the active workspaces.
func (a *App) restore(ctx context.Context) error {
	if err := a.svc.Workspaces.Hydrate(ctx); err != nil {
		return fmt.Errorf("restore persisted workspaces: %w", err)
	}
	if err := a.svc.Memory.SyncTaskContexts(ctx, a.svc.taskContexts()); err != nil {
		return fmt.Errorf("register Local Task contexts: %w", err)
	}
	a.svc.Workspaces.WatchActive()
	return nil
}

// Close stops every component in reverse build order and closes the database.
// Only the first call has an effect.
func (a *App) Close() error {
	a.lc.Stop()
	return nil
}

func closeDatabase(database *sql.DB) {
	if database == nil {
		return
	}
	if err := database.Close(); err != nil {
		log.Warn().Err(err).Msg("failed to close local database")
	}
}

// RPCServer exposes the JSON-RPC/WebSocket transport server to the daemon
// process layer. The app owns composition and lifecycle; the daemon only
// serves.
func (a *App) RPCServer() *rpc.Server {
	return a.transport.Server
}

// Relay exposes the relay client (connection state owned by internal/relay).
func (a *App) Relay() *relay.Client {
	return a.transport.Relay
}

// ServeAgentHook handles the agent hook HTTP ingress (pi notify bridge).
func (a *App) ServeAgentHook(w http.ResponseWriter, r *http.Request) {
	a.transport.Hook.ServeHTTP(w, r)
}
