// Package daemon runs the CLI daemon and builds its account-scoped services.
package daemon

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"net/http"

	"yishan/apps/cli/internal/account"
	modellist "yishan/apps/cli/internal/agent/catalog"
	"yishan/apps/cli/internal/agent/hook"
	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	agentmanager "yishan/apps/cli/internal/agent/pi/chat/process"
	contextstore "yishan/apps/cli/internal/desktopcontext"
	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/summarize"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/scheduledjob"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspaceprtracker "yishan/apps/cli/internal/workspace/pr"
	nodeworkspace "yishan/apps/cli/internal/workspace/service"
	workspacewatchers "yishan/apps/cli/internal/workspace/watchers"
)

// Config carries the daemon-side inputs Bootstrap needs to build the service
// graph. The database, runtime, and paths are resolved by the daemon process
// layer (account-scoped); Bootstrap composes the services around them.
type Config struct {
	Session     *account.Session
	NodeID      string
	LogFilePath string
	// AgentStderr captures managed agent process stderr. It follows the active
	// daemon log writer when account-scoped logging is enabled.
	AgentStderr io.Writer
	// DaemonWSEndpoint is the loopback endpoint injected into managed children.
	DaemonWSEndpoint string
	Database         *sql.DB
	// EnvDir is the profile (env root) directory: the token-usage pricing
	// cache stays machine/runtime-level and does not move with the account.
	EnvDir string
	// DataDir is the per-account data dir: settings, memory, and the local
	// database live here.
	DataDir      string
	SettingsPath string

	MemorySummarizer summarize.SummarizerConfig

	// TokenUsage overrides the default token-usage collector. Tests inject a
	// fake to record startup/shutdown calls. Nil builds the default collector.
	TokenUsage tokenusage.Service
	// LocalTaskKeyAllocator overrides cloud allocation in focused composition tests.
	LocalTaskKeyAllocator localtask.KeyAllocator

	// Relay configures the relay client (connection state owned by
	// internal/relay). Empty URL disables it.
	RelayEnabled bool
	RelayURL     string
	RelayToken   string
}

// App owns the daemon service graph, background tasks, and shutdown order.
type App struct {
	registry  *instance.Registry
	store     workspace.WorkspaceStore
	files     *files.FileService
	git       *git.GitService
	terminals *terminal.Manager

	memory       *memory.Service
	modelList    *modellist.Service
	agentMgr     *agentmanager.Manager
	tokenUsage   tokenusage.Service
	events       *eventbus.Hub
	watchers     *workspacewatchers.Watchers
	prTracker    *workspaceprtracker.Tracker
	contextStore *contextstore.Store
	database     *sql.DB
	NodeID       string
	logFilePath  string

	// serverCtx is the long-lived context RPC handlers use for server-side
	// work (memory searches, relayed creates).
	serverCtx context.Context

	// agentSvc is the agent application service (pi sessions, task runs).
	agentSvc *nodeagent.Service
	// workspaceSvc is the workspace application service (lifecycle, relay).
	workspaceSvc *nodeworkspace.Service
	// localTaskSvc is the local-only task application service.
	localTaskSvc *localtask.Service
	// hookIngress handles the agent hook HTTP ingress (pi notify bridge).
	hookIngress *hook.Ingress
	// router is the namespace routing table.
	router *rpc.Router
	// rpcServer is the JSON-RPC/WebSocket transport server.
	rpcServer *rpc.Server
	// relay is the relay client (connection state owned by internal/relay).
	relay *relay.Client
	// scheduledJobs owns the scheduler and background runs.
	scheduledJobs *scheduledjob.Runtime

	startSteps     []func()
	closeSteps     []func()
	fileCacheSubID uint64
}

// Bootstrap composes the daemon service graph for one account and starts its background work.
func Bootstrap(cfg Config) (*App, error) {
	app := &App{
		database: cfg.Database, NodeID: cfg.NodeID, logFilePath: cfg.LogFilePath, serverCtx: context.Background(),
	}
	projects, terminalRPC, piAuth := app.wireServices(cfg)
	// Hydration restores workspace state. WatchActive registers its filesystem watchers.
	if err := app.workspaceSvc.Hydrate(context.Background()); err != nil {
		return nil, fmt.Errorf("restore persisted workspaces: %w", err)
	}
	if err := app.memory.SyncTaskContexts(
		context.Background(),
		taskContextSource{tasks: app.localTaskSvc},
	); err != nil {
		return nil, fmt.Errorf("register Local Task contexts: %w", err)
	}
	app.workspaceSvc.WatchActive()
	app.wireLifecycle()
	app.Start()
	app.wireRPC(cfg, projects, terminalRPC, piAuth)

	// Start the scheduler after the relay and its callback consumers are wired.
	if err := app.wireScheduledJobs(cfg, projects); err != nil {
		return nil, err
	}
	return app, nil
}

// RPCServer exposes the JSON-RPC/WebSocket transport server to the daemon
// process layer. The app owns composition and lifecycle; the daemon only
// serves.
func (a *App) RPCServer() *rpc.Server {
	return a.rpcServer
}

// Relay exposes the relay client (connection state owned by internal/relay).
func (a *App) Relay() *relay.Client {
	return a.relay
}

// ServeAgentHook handles the agent hook HTTP ingress (pi notify bridge).
func (a *App) ServeAgentHook(w http.ResponseWriter, r *http.Request) {
	a.hookIngress.ServeHTTP(w, r)
}
