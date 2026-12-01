// Package daemon runs the CLI daemon and builds its account-scoped services.
package daemon

import (
	"context"
	"io"
	"net/http"
	"time"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	projectstore "yishan/apps/cli/internal/project/store"

	"database/sql"
	"fmt"

	"yishan/apps/cli/internal/account"
	modellist "yishan/apps/cli/internal/agent/catalog"
	agentenv "yishan/apps/cli/internal/agent/env"
	"yishan/apps/cli/internal/agent/hook"
	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	agentmanager "yishan/apps/cli/internal/agent/pi/chat/process"
	piauth "yishan/apps/cli/internal/agent/pi/home"
	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/analytics"
	analyticsstore "yishan/apps/cli/internal/analytics/store"
	"yishan/apps/cli/internal/clitools"
	contextstore "yishan/apps/cli/internal/desktopcontext"
	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/memory/summarize"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/preferences"
	preferencestore "yishan/apps/cli/internal/preferences/store"
	nodeproject "yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay"
	"yishan/apps/cli/internal/scheduledjob"
	jobstore "yishan/apps/cli/internal/scheduledjob/store"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/tokenusage"
	usageservice "yishan/apps/cli/internal/tokenusage/service"
	usagestore "yishan/apps/cli/internal/tokenusage/store"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/application"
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

	cleanupCtx     context.Context
	cancelCleanup  context.CancelFunc
	fileCacheSubID uint64
}

func resolveLocalTaskKeyAllocator(cfg Config, projects localtask.TaskPrefixes) localtask.KeyAllocator {
	if cfg.LocalTaskKeyAllocator != nil {
		return cfg.LocalTaskKeyAllocator
	}
	return localtask.NewLocalKeyAllocator(projects, localtaskstore.NewTaskKeyStore(cfg.Database))
}

// Bootstrap composes the daemon's service graph for one account. It mirrors
// the historical daemon startup order: workspace store → cleanup store →
// context store → token usage → memory → hydrate →
// watch → background tasks → rpc layer.
func Bootstrap(cfg Config) (*App, error) {
	filesService := files.NewFileService()
	registry := instance.NewRegistry(filesService)
	rawWorkspaceStore := sqlite.NewWorkspaceStore(cfg.Database)
	store := sqlite.NewStore(rawWorkspaceStore)
	gitService := git.NewGitService()
	terminals := terminal.NewManager()
	terminals.ConfigureSession(func(base []string, req terminal.StartRequest) []string {
		return agentenv.TerminalSessionEnv(base, agentenv.SessionContext{
			WorkspaceID: req.WorkspaceID, ProjectID: req.ProjectID, OrgID: req.OrgID,
			TabID: req.TabID, PaneID: req.PaneID,
		}, cfg.DaemonWSEndpoint)
	}, agentenv.ManagedBashRCFile())

	cleanupStore := sqlite.NewWorkspaceCleanupStore(cfg.Database)

	events := eventbus.NewHub()
	prTracker := workspaceprtracker.New(workspaceprtracker.TrackerDeps{
		Instances: registry,
		Gits:      gitService,
		PersistPR: func(ctx context.Context, workspaceID string, pr *workspace.WorkspacePullRequest) error {
			return store.UpsertPR(ctx, &workspace.StoredPullRequest{
				WorkspaceID:    workspaceID,
				OrganizationID: nodeworkspace.PROrgID(registry, workspaceID),
				PRID:           fmt.Sprintf("%d", pr.Number),
				Title: nodeworkspace.OptionalString(
					pr.Title,
				),
				URL:        nodeworkspace.OptionalString(pr.URL),
				Branch:     nodeworkspace.OptionalString(pr.Branch),
				BaseBranch: nodeworkspace.OptionalString(pr.BaseBranch),
				State:      nodeworkspace.PRState(pr),
				Metadata: nodeworkspace.OptionalString(
					nodeworkspace.MarshalPRMetadata(pr),
				),
				DetectedAt: nodeworkspace.PRDetectedAt(pr),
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

	var usageUploader usageservice.UsageUploader
	var relayTokens relay.TokenSource
	if cfg.Session != nil {
		usageUploader = cfg.Session
		relayTokens = cfg.Session
	}
	tokenUsage := cfg.TokenUsage
	if tokenUsage == nil {
		tokenUsage = usageservice.NewCollectorWithRepository(
			registry,
			usageUploader,
			usagestore.NewHourlyUsageStore(cfg.Database),
			cfg.EnvDir,
		)
	}

	agentLifecycleCtx, cancelAgentLifecycle := context.WithCancel(context.Background())
	cleanupCtx, cancelCleanup := context.WithCancel(context.Background())

	modelList := modellist.NewService()
	agentMgr := agentmanager.NewManagerWithStderr(cfg.AgentStderr)
	piAuth := nodeagent.NewManagedPiAuthStore()
	contextStore := contextstore.NewStore(cfg.SettingsPath)
	templateStore := localtaskstore.NewTemplateStore(cfg.DataDir)
	memorySvc := initMemoryService(cfg.DataDir, cfg.MemorySummarizer, cfg.DaemonWSEndpoint)

	usage := usageservice.NewUsageTracker()

	// Build the rpc service layer and the transport server, then the relay
	// client (it needs the rpc server and the service as its message handler).
	var projects nodeproject.Store
	var listProjects func(context.Context, string) ([]nodeproject.Project, error)
	if cfg.Database != nil {
		projects = projectstore.NewProjectStore(cfg.Database)
		listProjects = projects.ListByOrganization
	}
	projectSvc := nodeproject.NewService(nodeproject.Deps{
		Store:          projects,
		ListWorkspaces: rawWorkspaceStore.ListLiveByProject,
		NodeID:         cfg.NodeID,
	})
	var taskContexts memory.TaskContextSource
	localTaskSvc := localtask.NewService(localtask.Deps{
		Repository:      localtaskstore.NewLocalTaskStore(cfg.Database),
		Registry:        registry,
		WorkspaceLookup: store,
		ProjectResolver: projectSvc,
		KeyAllocator:    resolveLocalTaskKeyAllocator(cfg, projectSvc),
		Events:          events,
		TemplateStore:   templateStore,
		TaskContextsChanged: func() {
			memorySvc.RefreshTaskContexts(context.Background(), taskContexts)
		},
		TaskTitleChanged: func(ctx context.Context, taskID string, taskTitle string) {
			memorySvc.RefreshTaskContextTitle(ctx, taskContexts, taskID, taskTitle)
		},
	})
	taskContexts = taskContextSource{tasks: localTaskSvc}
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
		ListProjects: listProjects,
		NodeID:       cfg.NodeID,
		LogFilePath:  cfg.LogFilePath,
		ServerCtx:    context.Background(),
		CreateCompleted: func(plan application.CreatePlan, created workspace.Workspace, warnings []any) {
			agentSvc.PublishWorkspaceCreateCompleted(plan, created, warnings)
		},
		Usage: usage,
		WorkspaceAvailabilityChanged: func() {
			memorySvc.RefreshTaskContexts(context.Background(), taskContexts)
		},
		LinkLocalTaskWorkspace: func(ctx context.Context, taskID string, workspaceID string) error {
			_, err := localTaskSvc.LinkWorkspace(
				ctx,
				localtask.LocalTaskLinkWorkspaceParams{TaskID: taskID, WorkspaceID: workspaceID},
			)
			return err
		},
		UnlinkLocalTaskWorkspace: localTaskSvc.UnlinkWorkspaceAssociations,
	})
	agentSvc = nodeagent.NewService(nodeagent.Deps{
		Workspace:            workspaceSvc,
		AgentMgr:             agentMgr,
		PIAuth:               piAuth,
		ModelList:            modelList,
		Events:               events,
		Terminals:            terminals,
		ContextStore:         contextStore,
		AgentLifecycleCtx:    agentLifecycleCtx,
		AgentLifecycleCancel: cancelAgentLifecycle,
		DaemonWSEndpoint:     cfg.DaemonWSEndpoint,
		ServerCtx:            context.Background(),
	})
	workspaceSvc.SetAgentCleanupLifecycle(
		func(ctx context.Context, workspaceID string) (application.AgentCleanup, error) {
			handle, err := agentSvc.BeginWorkspaceAgentCleanup(ctx, workspaceID)
			return workspaceAgentCleanup{service: agentSvc, handle: handle}, err
		},
	)
	terminalSvc := terminal.NewService(terminal.Deps{
		Workspace: func(workspaceID string) (string, string, string, error) {
			ws, err := workspaceSvc.GetWorkspace(workspaceID)
			return ws.Path, ws.ProjectID, ws.OrgID, err
		},
		Terminals: terminals,
		Events:    events,
	})

	var hookMemory hook.MemorySummarizer
	if memorySvc != nil {
		hookMemory = memorySvc
	}
	hookIngress := hook.NewIngress(hook.IngressDeps{
		Events:     events,
		TokenUsage: tokenUsage,
		Memory:     hookMemory,
		Registry:   registry,
		Usage:      usage,
		Terminals:  terminals,
	})

	app := &App{
		registry:      registry,
		store:         store,
		files:         filesService,
		git:           gitService,
		terminals:     terminals,
		memory:        memorySvc,
		modelList:     modelList,
		agentMgr:      agentMgr,
		piAuth:        piAuth,
		tokenUsage:    tokenUsage,
		events:        events,
		watchers:      watchers,
		prTracker:     prTracker,
		cleanupStore:  cleanupStore,
		contextStore:  contextStore,
		database:      cfg.Database,
		NodeID:        cfg.NodeID,
		logFilePath:   cfg.LogFilePath,
		serverCtx:     context.Background(),
		cleanupCtx:    cleanupCtx,
		cancelCleanup: cancelCleanup,
		agentSvc:      agentSvc,
		workspaceSvc:  workspaceSvc,
		localTaskSvc:  localTaskSvc,
		hookIngress:   hookIngress,
	}

	// Restore persisted workspaces and register a filesystem watcher for every
	// active one (see WatchActiveWorkspaces for why hydration is not enough).
	if err := workspaceSvc.Hydrate(context.Background()); err != nil {
		return nil, fmt.Errorf("restore persisted workspaces: %w", err)
	}
	if err := memorySvc.SyncTaskContexts(context.Background(), taskContexts); err != nil {
		return nil, fmt.Errorf("register Local Task contexts: %w", err)
	}
	workspaceSvc.WatchActive()

	// Background tasks (and the lifecycle contexts that bound them).
	app.Start()

	analyticsSvc := analytics.NewService(analytics.Deps{Store: analyticsstore.NewAnalyticsStore(cfg.Database)})
	app.router = rpc.NewRouter()
	workspaceSvc.Register(app.router)
	registerHostRPC(app.router, events)
	modelList.Register(app.router)
	clitools.Register(app.router)
	memorySvc.RegisterConfigRPC(app.router, cfg.SettingsPath)
	contextStore.Register(app.router)
	preferences.NewService(preferences.Deps{Store: preferencestore.NewPreferenceStore(cfg.Database)}).
		Register(app.router)
	cfg.Session.Register(app.router)
	terminalSvc.Register(app.router)
	projectSvc.Register(app.router)
	localTaskSvc.Register(app.router)
	analyticsSvc.Register(app.router)
	agentSvc.Register(app.router)
	app.rpcServer = rpc.NewServer(appHandler{router: app.router, agent: agentSvc})
	app.rpcServer.BinaryFrameHandler = terminalSvc
	app.relay = relay.NewClient(relay.ClientConfig{
		Session: relayTokens, NodeID: cfg.NodeID, URL: cfg.RelayURL, StaticToken: cfg.RelayToken, Server: app.rpcServer,
	})

	// Constructing Scheduler starts its internal workers. Defer that until
	// the relay and every relay callback consumer are fully wired.
	var scheduledJobsErr error
	app.scheduledJobs, scheduledJobsErr = newScheduledJobRuntime(cfg, projectSvc)
	if scheduledJobsErr != nil {
		return nil, fmt.Errorf("compose scheduled jobs: %w", scheduledJobsErr)
	}
	app.scheduledJobs.Register(app.router)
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

// workspaceAgentCleanup binds one Pi cleanup handle to its owning service.
type workspaceAgentCleanup struct {
	service *nodeagent.Service
	handle  *nodeagent.WorkspaceAgentCleanup
}

func (c workspaceAgentCleanup) Abort()  { c.service.AbortWorkspaceAgentCleanup(c.handle) }
func (c workspaceAgentCleanup) Commit() { c.service.CommitWorkspaceAgentCleanup(c.handle) }

// taskContextSource maps Local Task directories to memory index references.
type taskContextSource struct{ tasks *localtask.Service }

func (s taskContextSource) ListTaskContexts(ctx context.Context) ([]index.TaskContextRef, error) {
	roots, err := s.tasks.ListContextRoots(ctx)
	if err != nil {
		return nil, err
	}
	refs := make([]index.TaskContextRef, 0, len(roots))
	for _, root := range roots {
		refs = append(refs, index.TaskContextRef{
			Directory: root.Directory, TaskID: root.TaskID, TaskTitle: root.TaskTitle, ProjectID: root.ProjectID,
		})
	}
	return refs, nil
}

// newScheduledJobRuntime wires the scheduled job service and scheduler.
func newScheduledJobRuntime(cfg Config, projectSvc *nodeproject.Service) (*scheduledjob.Runtime, error) {
	workspaces := sqlite.NewWorkspaceStore(cfg.Database)
	runner := agentrun.Runner{DaemonWSEndpoint: cfg.DaemonWSEndpoint, Timeout: 5 * time.Minute, Scheduled: true}
	return scheduledjob.NewRuntime(scheduledjob.Deps{
		Store: jobstore.NewScheduledJobStore(cfg.Database), NodeID: cfg.NodeID,
		ProjectOrganization: func(ctx context.Context, projectID string) (string, bool, error) {
			project, found, err := projectSvc.Project(ctx, projectID)
			return project.OrganizationID, found, err
		},
		ProjectPath: func(ctx context.Context, projectID string) string {
			primary, found, err := workspaces.PrimaryWorkspace(ctx, projectID, cfg.NodeID)
			if err != nil || !found {
				return ""
			}
			return primary.LocalPath
		},
		RunAgent: func(ctx context.Context, agentKind, prompt, model, projectPath string) (string, error) {
			return runner.Run(ctx, agentKind, model, prompt, projectPath)
		},
	})
}
