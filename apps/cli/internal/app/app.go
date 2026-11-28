// Package app is the CLI daemon's composition root: it owns dependency
// composition, startup, and shutdown. app.App builds the full account-scoped
// service graph (registry, stores, capabilities, domain owners, the local
// node.Service, the rpc transport layer, and the relay client) and owns the
// background tasks and the shutdown order. It contains no application
// operations — those live in node.Service and the domain owners.
package app

import (
	"context"
	"io"
	"net/http"

	"database/sql"
	"fmt"
	"path/filepath"
	"sync"

	"yishan/apps/cli/internal/adapter/cloud/session"
	"yishan/apps/cli/internal/adapter/relay"
	"yishan/apps/cli/internal/adapter/sqlite"
	piauth "yishan/apps/cli/internal/agent/auth"
	modellist "yishan/apps/cli/internal/agent/catalog"
	agentmanager "yishan/apps/cli/internal/agent/process"
	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/memory"
	nodeagent "yishan/apps/cli/internal/node/agent"
	nodeagentsession "yishan/apps/cli/internal/node/agentsession"
	"yishan/apps/cli/internal/node/context"
	"yishan/apps/cli/internal/node/hook"
	nodelocaltask "yishan/apps/cli/internal/node/localtask"
	nodeoverview "yishan/apps/cli/internal/node/overview"
	nodeproject "yishan/apps/cli/internal/node/project"
	nodescheduledjob "yishan/apps/cli/internal/node/scheduledjob"
	nodesystem "yishan/apps/cli/internal/node/system"
	nodeterminal "yishan/apps/cli/internal/node/terminal"
	nodeworkspace "yishan/apps/cli/internal/node/workspace"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/application"
	"yishan/apps/cli/internal/workspace/instance"
	workspaceprtracker "yishan/apps/cli/internal/workspace/pr"
	workspacewatchers "yishan/apps/cli/internal/workspace/watchers"
)

// Config carries the daemon-side inputs Bootstrap needs to build the service
// graph. The database, runtime, and paths are resolved by the daemon process
// layer (account-scoped); Bootstrap composes the services around them.
type Config struct {
	Session     *session.Session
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

	MemorySummarizer memory.SummarizerConfig

	// TokenUsage overrides the default token-usage collector. Tests inject a
	// fake to record startup/shutdown calls. Nil builds the default collector.
	TokenUsage tokenusage.Service
	// LocalTaskKeyAllocator overrides cloud allocation in focused composition tests.
	LocalTaskKeyAllocator nodelocaltask.KeyAllocator

	// AgentHome is the Yishan agent's home (~/.yishan/agent). Empty leaves the
	// agent off, so compositions that do not set it touch no agent files.
	AgentHome string
	// AgentCredentialImport is an auth.json whose API keys the agent imports
	// once, read-only (the managed pi home's). Empty imports nothing.
	AgentCredentialImport string
	// AgentModelNetwork lets the agent refresh model catalogs over the network
	// in the background after start-up.
	AgentModelNetwork bool

	// Relay configures the relay client (connection state owned by
	// internal/relay). Empty URL disables it.
	RelayEnabled bool
	RelayURL     string
	RelayToken   string
}

// App is the daemon's composition root. It owns the composed service graph,
// the background tasks (Start), and the shutdown order (Close). Application
// operations live in node.Service; App only composes and coordinates
// lifecycle.
type App struct {
	registry  *instance.Registry
	store     workspace.WorkspaceStore
	files     *files.FileService
	git       *git.GitService
	terminals *terminal.Manager

	memory       *memory.Service
	modelList    *modellist.Service
	agentMgr     *agentmanager.Manager
	piAuth       *piauth.Store
	tokenUsage   tokenusage.Service
	events       *eventbus.Hub
	watchers     *workspacewatchers.Watchers
	prTracker    *workspaceprtracker.Tracker
	cleanupStore *sqlite.WorkspaceCleanupStore
	contextStore *contextstore.Store
	database     *sql.DB
	Session      *session.Session
	NodeID       string
	logFilePath  string

	// agentLifecycleCtx bounds pi agent process lifetimes; Close cancels it
	// before stopping the agent manager.
	agentLifecycleCtx context.Context
	// serverCtx is the long-lived context RPC handlers use for server-side
	// work (memory searches, relayed creates).
	serverCtx context.Context

	// agentSvc is the agent application service (pi sessions, task runs).
	agentSvc *nodeagent.Service
	// agentSessionSvc is the Yishan agent (agentSession.*); nil when it is off.
	agentSessionSvc *nodeagentsession.Service
	// workspaceSvc is the workspace application service (lifecycle, relay).
	workspaceSvc *nodeworkspace.Service
	// localTaskSvc is the local-only task application service.
	localTaskSvc *nodelocaltask.Service
	// hookIngress handles the agent hook HTTP ingress (pi notify bridge).
	hookIngress *hook.Ingress
	// router is the namespace routing table.
	router *rpc.Router
	// rpcServer is the JSON-RPC/WebSocket transport server.
	rpcServer *rpc.Server
	// relay is the relay client (connection state owned by internal/relay).
	relay *relay.Client
	// scheduledJobs owns the local scheduler and background runs.
	scheduledJobs *scheduledJobsRuntime

	cleanupCtx            context.Context
	cancelCleanup         context.CancelFunc
	cancelAgentLifecycle  context.CancelFunc
	fileCacheSubID        uint64
	localTaskBackfillOnce sync.Once
	localTaskBackfillWG   sync.WaitGroup
}

func resolveLocalTaskKeyAllocator(cfg Config, projects taskPrefixes) nodelocaltask.KeyAllocator {
	if cfg.LocalTaskKeyAllocator != nil {
		return cfg.LocalTaskKeyAllocator
	}
	return newLocalKeyAllocator(projects, sqlite.NewTaskKeyStore(cfg.Database))
}

// Bootstrap composes the daemon's service graph for one account. It mirrors
// the historical daemon startup order: workspace store → cleanup store →
// context store → token usage → memory → hydrate →
// watch → background tasks → rpc layer.
func Bootstrap(cfg Config) (*App, error) {
	filesService := files.NewFileService()
	registry := instance.NewRegistry(filesService)
	store := sqlite.NewStore(sqlite.NewWorkspaceStore(cfg.Database))
	gitService := git.NewGitService()
	terminals := terminal.NewManager()
	terminals.SetDaemonWSEndpoint(cfg.DaemonWSEndpoint)

	legacyCleanupPath := filepath.Join(cfg.DataDir, sqlite.PendingCleanupFileName)
	cleanupStore, err := sqlite.NewWorkspaceCleanupStore(cfg.Database, legacyCleanupPath)
	if err != nil {
		return nil, fmt.Errorf("create workspace cleanup store: %w", err)
	}

	events := eventbus.NewHub()
	prTracker := workspaceprtracker.New(workspaceprtracker.TrackerDeps{
		Instances: registry,
		Gits:      gitService,
		PersistPR: func(ctx context.Context, workspaceID string, pr *workspace.WorkspacePullRequest) error {
			return store.UpsertPR(ctx, &workspace.StoredPullRequest{
				WorkspaceID: workspaceID, OrganizationID: nodeworkspace.PROrgID(registry, workspaceID), PRID: fmt.Sprintf("%d", pr.Number),
				Title: nodeworkspace.OptionalString(pr.Title), URL: nodeworkspace.OptionalString(pr.URL), Branch: nodeworkspace.OptionalString(pr.Branch),
				BaseBranch: nodeworkspace.OptionalString(pr.BaseBranch), State: nodeworkspace.PRState(pr),
				Metadata: nodeworkspace.OptionalString(nodeworkspace.MarshalPRMetadata(pr)), DetectedAt: nodeworkspace.PRDetectedAt(pr),
				ResolvedAt: nodeworkspace.PRResolvedAt(pr),
			})
		},
		ResolvePR: func(ctx context.Context, workspaceID string, prNumber int) error {
			return store.ResolvePR(ctx, workspaceID, fmt.Sprintf("%d", prNumber))
		},
		OnPullRequestUpdated: func(event workspaceprtracker.PullRequestUpdatedEvent) {
			nodeworkspace.PublishPullRequestUpdated(events, event)
		},
	})
	watchers := nodeworkspace.NewWatchers(events, prTracker.RefreshWorkspaceByPath)
	// Watcher and PR-tracker cleanup follows instance removal (close, rollback,
	// or same-path replacement in the registry).
	registry.SetOnRemoved(func(workspaceID string, path string) {
		watchers.Unwatch(path)
		prTracker.StopTracking(workspaceID)
	})

	tokenUsage := cfg.TokenUsage
	if tokenUsage == nil {
		tokenUsage = tokenusage.NewCollectorWithRepository(
			registry,
			cfg.Session,
			sqlite.NewHourlyUsageStore(cfg.Database),
			cfg.EnvDir,
		)
	}

	agentLifecycleCtx, cancelAgentLifecycle := context.WithCancel(context.Background())
	cleanupCtx, cancelCleanup := context.WithCancel(context.Background())

	modelList := modellist.NewService()
	agentMgr := agentmanager.NewManagerWithStderr(cfg.AgentStderr)
	piAuth := nodeagent.NewManagedPiAuthStore()
	contextStore := contextstore.NewStore(cfg.SettingsPath)
	templateStore := nodelocaltask.NewTemplateStore(cfg.DataDir)
	memorySvc := initMemoryService(cfg.DataDir, cfg.MemorySummarizer, cfg.DaemonWSEndpoint)

	usage := hook.NewUsageTracker()

	// Build the rpc service layer and the transport server, then the relay
	// client (it needs the rpc server and the service as its message handler).
	projectSvc := nodeproject.NewService(nodeproject.Deps{
		Session:  cfg.Session,
		Database: cfg.Database,
		NodeID:   cfg.NodeID,
	})
	var localTaskSvc *nodelocaltask.Service
	localTaskSvc = nodelocaltask.NewService(nodelocaltask.Deps{
		Repository:      sqlite.NewLocalTaskStore(cfg.Database),
		Registry:        registry,
		WorkspaceStore:  store,
		ProjectResolver: projectSvc,
		KeyAllocator:    resolveLocalTaskKeyAllocator(cfg, projectSvc),
		Events:          events,
		TemplateStore:   templateStore,
		TaskContextsChanged: func() {
			refreshTaskContextRegistrations(context.Background(), memorySvc, localTaskSvc)
		},
		TaskTitleChanged: func(ctx context.Context, taskID string, taskTitle string) {
			refreshTaskContextTitle(ctx, memorySvc, localTaskSvc, taskID, taskTitle)
		},
	})
	var agentSvc *nodeagent.Service
	workspaceSvc := nodeworkspace.NewService(nodeworkspace.Deps{
		Registry:     registry,
		Store:        store,
		Files:        filesService,
		Git:          gitService,
		Terminals:    terminals,
		Memory:       memorySvc,
		TokenUsage:   tokenUsage,
		Events:       events,
		Watchers:     watchers,
		PRTracker:    prTracker,
		CleanupStore: cleanupStore,
		Database:     cfg.Database,
		Session:      cfg.Session,
		NodeID:       cfg.NodeID,
		LogFilePath:  cfg.LogFilePath,
		ServerCtx:    context.Background(),
		CreateCompleted: func(plan application.CreatePlan, created workspace.Workspace, warnings []any) {
			agentSvc.PublishWorkspaceCreateCompleted(plan, created, warnings)
		},
		Usage: usage,
		WorkspaceAvailabilityChanged: func() {
			refreshTaskContextRegistrations(context.Background(), memorySvc, localTaskSvc)
		},
		LinkLocalTaskWorkspace: func(ctx context.Context, taskID string, workspaceID string) error {
			_, err := localTaskSvc.LinkWorkspace(ctx, rpc.LocalTaskLinkWorkspaceParams{TaskID: taskID, WorkspaceID: workspaceID})
			return err
		},
		UnlinkLocalTaskWorkspace: localTaskSvc.UnlinkWorkspaceAssociations,
	})
	agentSvc = nodeagent.NewService(nodeagent.Deps{
		Workspace:         workspaceSvc,
		AgentMgr:          agentMgr,
		PIAuth:            piAuth,
		ModelList:         modelList,
		Events:            events,
		Terminals:         terminals,
		ContextStore:      contextStore,
		AgentLifecycleCtx: agentLifecycleCtx,
		DaemonWSEndpoint:  cfg.DaemonWSEndpoint,
		ServerCtx:         context.Background(),
	})
	workspaceSvc.SetAgentCleanupLifecycle(
		func(ctx context.Context, workspaceID string) (any, error) {
			return agentSvc.BeginWorkspaceAgentCleanup(ctx, workspaceID)
		},
		func(handle any) {
			cleanup, ok := handle.(*nodeagent.WorkspaceAgentCleanup)
			if ok {
				agentSvc.AbortWorkspaceAgentCleanup(cleanup)
			}
		},
		func(handle any) {
			cleanup, ok := handle.(*nodeagent.WorkspaceAgentCleanup)
			if ok {
				agentSvc.CommitWorkspaceAgentCleanup(cleanup)
			}
		},
	)
	agentSessionSvc := newAgentSessionService(cfg, workspaceSvc)
	terminalSvc := nodeterminal.NewService(nodeterminal.Deps{
		Workspace: workspaceSvc,
		Terminals: terminals,
		Events:    events,
		Session:   cfg.Session,
		NodeID:    cfg.NodeID,
	})

	hookIngress := hook.NewIngress(hook.IngressDeps{
		Events:     events,
		TokenUsage: tokenUsage,
		Memory:     memorySvc,
		Registry:   registry,
		Usage:      usage,
	})

	app := &App{
		registry:             registry,
		store:                store,
		files:                filesService,
		git:                  gitService,
		terminals:            terminals,
		memory:               memorySvc,
		modelList:            modelList,
		agentMgr:             agentMgr,
		piAuth:               piAuth,
		tokenUsage:           tokenUsage,
		events:               events,
		watchers:             watchers,
		prTracker:            prTracker,
		cleanupStore:         cleanupStore,
		contextStore:         contextStore,
		database:             cfg.Database,
		Session:              cfg.Session,
		NodeID:               cfg.NodeID,
		logFilePath:          cfg.LogFilePath,
		serverCtx:            context.Background(),
		agentLifecycleCtx:    agentLifecycleCtx,
		cancelAgentLifecycle: cancelAgentLifecycle,
		cleanupCtx:           cleanupCtx,
		cancelCleanup:        cancelCleanup,
		agentSvc:             agentSvc,
		agentSessionSvc:      agentSessionSvc,
		workspaceSvc:         workspaceSvc,
		localTaskSvc:         localTaskSvc,
		hookIngress:          hookIngress,
	}

	// Restore persisted workspaces and register a filesystem watcher for every
	// active one (see WatchActiveWorkspaces for why hydration is not enough).
	if err := workspaceSvc.Hydrate(context.Background()); err != nil {
		return nil, fmt.Errorf("restore persisted workspaces: %w", err)
	}
	if err := loadTaskContextRegistrations(context.Background(), memorySvc, localTaskSvc); err != nil {
		return nil, fmt.Errorf("register Local Task contexts: %w", err)
	}
	workspaceSvc.WatchActive()

	// Background tasks (and the lifecycle contexts that bound them).
	app.Start()

	systemSvc := nodesystem.NewService(nodesystem.Deps{
		Preferences:  sqlite.NewPreferenceStore(cfg.Database),
		Session:      cfg.Session,
		Events:       events,
		ModelList:    modelList,
		TokenUsage:   tokenUsage,
		Memory:       memorySvc,
		TaskContexts: localTaskSvc,
		Registry:     registry,
		ContextStore: contextStore,
		SettingsPath: cfg.SettingsPath,
		ServerCtx:    context.Background(),
	})
	overviewSvc := nodeoverview.NewService(nodeoverview.Deps{Store: sqlite.NewOverviewStore(cfg.Database)})
	scheduledJobSvc := newScheduledJobService(cfg, projectSvc)
	app.router = buildNamespaceRouter(agentSvc, workspaceSvc, terminalSvc, projectSvc, systemSvc, localTaskSvc, overviewSvc, scheduledJobSvc)
	if agentSessionSvc != nil {
		app.router.Register("agentSession", &rpc.AgentSessionHandler{Services: agentSessionSvc})
	}
	app.rpcServer = rpc.NewServer(appHandler{router: app.router, agent: agentSvc})
	app.rpcServer.BinaryFrameHandler = terminalSvc
	app.relay = relay.NewClient(relay.ClientConfig{
		Session: cfg.Session, NodeID: cfg.NodeID, URL: cfg.RelayURL, StaticToken: cfg.RelayToken, Server: app.rpcServer,
	})

	// Constructing LocalScheduler starts its internal workers. Defer that until
	// the relay and every relay callback consumer are fully wired.
	var scheduledJobsErr error
	app.scheduledJobs, scheduledJobsErr = newScheduledJobs(scheduledJobSvc)
	if scheduledJobsErr != nil {
		return nil, fmt.Errorf("compose scheduled jobs: %w", scheduledJobsErr)
	}
	if err := app.scheduledJobs.Start(); err != nil {
		return nil, fmt.Errorf("start scheduled jobs: %w", err)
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

// NewRouter builds the namespace routing table for the node services (test
// and composition helper; Bootstrap wires it into the app).
func NewRouter(agentSvc *nodeagent.Service, workspaceSvc *nodeworkspace.Service, terminalSvc *nodeterminal.Service, projectSvc *nodeproject.Service, systemSvc *nodesystem.Service, localTaskSvc *nodelocaltask.Service, overviewSvc *nodeoverview.Service, scheduledJobSvc *nodescheduledjob.Service) *rpc.Router {
	return buildNamespaceRouter(agentSvc, workspaceSvc, terminalSvc, projectSvc, systemSvc, localTaskSvc, overviewSvc, scheduledJobSvc)
}

// newScheduledJobService composes the scheduled job service; its scheduler
// hooks are attached by newScheduledJobs.
func newScheduledJobService(cfg Config, projectSvc *nodeproject.Service) *nodescheduledjob.Service {
	return nodescheduledjob.NewService(nodescheduledjob.Deps{
		Database: cfg.Database, NodeID: cfg.NodeID, Session: cfg.Session,
		EnsureProjectsImported: projectSvc.EnsureImported,
		RunAgent: func(ctx context.Context, agentKind, prompt, model, projectPath string) (string, error) {
			return nodesystem.RunAgent(ctx, agentKind, prompt, model, projectPath, cfg.DaemonWSEndpoint)
		},
	})
}
