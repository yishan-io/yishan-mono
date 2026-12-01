package daemon

import (
	"context"
	"fmt"

	modellist "yishan/apps/cli/internal/agent/catalog"
	agentenv "yishan/apps/cli/internal/agent/env"
	"yishan/apps/cli/internal/agent/hook"
	nodeagent "yishan/apps/cli/internal/agent/pi/chat"
	agentmanager "yishan/apps/cli/internal/agent/pi/chat/process"
	piauth "yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	nodeproject "yishan/apps/cli/internal/project"
	projectstore "yishan/apps/cli/internal/project/store"
	"yishan/apps/cli/internal/terminal"
	usageservice "yishan/apps/cli/internal/tokenusage/service"
	usagestore "yishan/apps/cli/internal/tokenusage/store"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/contextlink"
	"yishan/apps/cli/internal/workspace/instance"
	workspaceprtracker "yishan/apps/cli/internal/workspace/pr"
	nodeworkspace "yishan/apps/cli/internal/workspace/service"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func (a *App) wireServices(cfg Config) (*nodeproject.Service, *terminal.Service, *piauth.Store) {
	filesService := files.NewFileServiceWithListingHook(contextlink.MergeContextLinkEntries)
	a.files = filesService
	a.registry = instance.NewRegistry(filesService)
	store := workspacestore.NewWorkspaceStore(cfg.Database)
	a.store = store
	pullRequests := workspacestore.NewPullRequests(cfg.Database)
	a.git = git.NewGitService()
	a.terminals = newTerminalManager(cfg.DaemonWSEndpoint)
	cleanupStore := workspacestore.NewWorkspaceCleanupStore(cfg.Database)
	a.events = eventbus.NewHub()
	a.wireWorkspaceObservers(pullRequests)
	a.wireTokenUsage(cfg)

	agentCtx, cancelAgent := context.WithCancel(context.Background())
	a.modelList = modellist.NewService()
	a.agentMgr = agentmanager.NewManagerWithStderr(cfg.AgentStderr)
	piAuth, _ := piauth.NewManagedStore() // A nil store reports unavailable through RPC.
	templateStore := localtaskstore.NewTemplateStore(cfg.DataDir)
	a.memory = initMemoryService(
		cfg.DataDir,
		memory.LoadConfig(agentCtx, preferenceStore(cfg.Database)),
		cfg.DaemonWSEndpoint,
	)
	usage := usageservice.NewUsageTracker()

	var projects nodeproject.Store
	var listProjects func(context.Context, string) ([]nodeproject.Project, error)
	if cfg.Database != nil {
		projects = projectstore.NewProjectStore(cfg.Database)
		listProjects = projects.ListByOrganization
	}
	projectSvc := nodeproject.NewService(nodeproject.Deps{
		Store: projects, ListWorkspaces: a.listProjectWorkspaces(store), NodeID: cfg.NodeID,
	})
	a.wireLocalTasks(cfg, projectSvc, templateStore)
	a.wireWorkspace(cfg, pullRequests, cleanupStore, listProjects, usage)
	a.wireWorkspaceAgent(cfg, agentCtx, cancelAgent)
	terminalSvc := a.newTerminalService()
	a.wireHookIngress(usage)
	return projectSvc, terminalSvc, piAuth
}

// listProjectWorkspaces lists a project's live workspace rows with the runtime
// state and health of their open instances applied.
func (a *App) listProjectWorkspaces(
	store *workspacestore.WorkspaceStore,
) func(context.Context, string) ([]workspace.Record, error) {
	return func(ctx context.Context, projectID string) ([]workspace.Record, error) {
		records, err := store.ListLiveByProject(ctx, projectID)
		return a.registry.ApplyRuntime(records), err
	}
}

func newTerminalManager(endpoint string) *terminal.Manager {
	terminals := terminal.NewManager()
	terminals.ConfigureSession(func(base []string, req terminal.StartRequest) []string {
		return agentenv.TerminalSessionEnv(base, agentenv.SessionContext{
			WorkspaceID: req.WorkspaceID, ProjectID: req.ProjectID, OrgID: req.OrgID,
			TabID: req.TabID, PaneID: req.PaneID,
		}, endpoint)
	}, agentenv.ManagedBashRCFile())
	return terminals
}

func (a *App) wireWorkspaceObservers(pullRequests *workspacestore.PullRequests) {
	prTracker := workspaceprtracker.New(workspaceprtracker.TrackerDeps{
		Instances: a.registry,
		Gits:      a.git,
		PersistPR: func(ctx context.Context, workspaceID string, pr *workspace.WorkspacePullRequest) error {
			ws, _ := a.registry.Get(workspaceID)
			return pullRequests.UpsertPR(ctx, workspaceID, ws.OrgID, pr)
		},
		ResolvePR: func(ctx context.Context, workspaceID string, prNumber int) error {
			return pullRequests.ResolvePR(ctx, workspaceID, fmt.Sprintf("%d", prNumber))
		},
		OnPullRequestUpdated: func(event workspaceprtracker.PullRequestUpdatedEvent) {
			nodeworkspace.PublishPullRequestUpdated(a.events, event)
		},
	})
	watchers := nodeworkspace.NewWatchers(a.events, prTracker.RefreshWorkspaceByPath)
	// Watcher and PR tracker cleanup follows instance removal, including replacement.
	a.registry.SetOnRemoved(func(workspaceID string, path string) {
		watchers.Unwatch(path)
		prTracker.StopTracking(workspaceID)
	})
	a.prTracker, a.watchers = prTracker, watchers
}

func (a *App) wireTokenUsage(cfg Config) {
	a.tokenUsage = cfg.TokenUsage
	if a.tokenUsage == nil {
		a.tokenUsage = usageservice.NewCollectorWithRepository(
			a.registry, usagestore.NewHourlyUsageStore(cfg.Database), cfg.EnvDir,
		)
	}
}

func (a *App) wireLocalTasks(cfg Config, projectSvc *nodeproject.Service, templates *localtaskstore.TemplateStore) {
	var taskContexts memory.TaskContextSource
	a.localTaskSvc = localtask.NewService(localtask.Deps{
		Repository:      localtaskstore.NewLocalTaskStore(cfg.Database),
		Registry:        a.registry,
		WorkspaceLookup: a.store,
		ProjectResolver: projectSvc,
		KeyAllocator:    resolveLocalTaskKeyAllocator(cfg, projectSvc),
		Events:          a.events,
		TemplateStore:   templates,
		TaskContextsChanged: func() {
			a.memory.RefreshTaskContexts(context.Background(), taskContexts)
		},
		TaskTitleChanged: func(ctx context.Context, taskID string, taskTitle string) {
			a.memory.RefreshTaskContextTitle(ctx, taskContexts, taskID, taskTitle)
		},
	})
	taskContexts = taskContextSource{tasks: a.localTaskSvc}
}

func resolveLocalTaskKeyAllocator(cfg Config, projects localtask.TaskPrefixes) localtask.KeyAllocator {
	if cfg.LocalTaskKeyAllocator != nil {
		return cfg.LocalTaskKeyAllocator
	}
	return localtask.NewLocalKeyAllocator(projects, localtaskstore.NewTaskKeyStore(cfg.Database))
}

func (a *App) wireWorkspace(
	cfg Config, pullRequests *workspacestore.PullRequests, cleanupStore *workspacestore.WorkspaceCleanupStore,
	listProjects func(context.Context, string) ([]nodeproject.Project, error), usage *usageservice.UsageTracker,
) {
	a.workspaceSvc = nodeworkspace.NewService(nodeworkspace.Deps{
		Registry: a.registry, Store: a.store, PullRequests: pullRequests,
		Files: a.files, Git: a.git, Terminals: a.terminals, Memory: a.memory,
		TokenUsage: a.tokenUsage, Events: a.events, Watchers: a.watchers, PRTracker: a.prTracker,
		CleanupStore: cleanupStore, Database: cfg.Database, ListProjects: listProjects,
		NodeID: cfg.NodeID, LogFilePath: cfg.LogFilePath, ServerCtx: context.Background(),
		Usage: usage,
		WorkspaceAvailabilityChanged: func() {
			a.memory.RefreshTaskContexts(context.Background(), taskContextSource{tasks: a.localTaskSvc})
		},
		LinkLocalTaskWorkspace: func(ctx context.Context, taskID string, workspaceID string) error {
			_, err := a.localTaskSvc.LinkWorkspace(
				ctx, localtask.LocalTaskLinkWorkspaceParams{TaskID: taskID, WorkspaceID: workspaceID},
			)
			return err
		},
		UnlinkLocalTaskWorkspace: a.localTaskSvc.UnlinkWorkspaceAssociations,
	})
}

func (a *App) wireWorkspaceAgent(cfg Config, ctx context.Context, cancel context.CancelFunc) {
	agentSvc := nodeagent.NewService(nodeagent.Deps{
		Workspace: a.workspaceSvc, AgentMgr: a.agentMgr, ModelList: a.modelList,
		Events: a.events, Terminals: a.terminals, AgentLifecycleCtx: ctx, AgentLifecycleCancel: cancel,
		DaemonWSEndpoint: cfg.DaemonWSEndpoint, ServerCtx: context.Background(),
	})
	a.agentSvc = agentSvc
	a.workspaceSvc.SetCreateFollowUp(agentSvc)
	a.workspaceSvc.SetAgentCleanupLifecycle(
		func(ctx context.Context, workspaceID string) (nodeworkspace.AgentCleanup, error) {
			handle, err := agentSvc.BeginWorkspaceAgentCleanup(ctx, workspaceID)
			return workspaceAgentCleanup{service: agentSvc, handle: handle}, err
		},
	)
}

func (a *App) newTerminalService() *terminal.Service {
	return terminal.NewService(terminal.Deps{
		Workspace: func(workspaceID string) (string, string, string, error) {
			ws, err := a.workspaceSvc.GetWorkspace(workspaceID)
			return ws.Path, ws.ProjectID, ws.OrgID, err
		},
		Terminals: a.terminals,
		Events:    a.events,
	})
}

func (a *App) wireHookIngress(usage *usageservice.UsageTracker) {
	var hookMemory hook.MemorySummarizer
	if a.memory != nil {
		hookMemory = a.memory
	}
	a.hookIngress = hook.NewIngress(hook.IngressDeps{
		Events: a.events, TokenUsage: a.tokenUsage, Memory: hookMemory,
		Registry: a.registry, Usage: usage, Terminals: a.terminals,
	})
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
