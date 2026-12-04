package app

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"time"

	agentcatalog "yishan/apps/cli/internal/agent/catalog"
	agentchat "yishan/apps/cli/internal/agent/pi/chat"
	pihome "yishan/apps/cli/internal/agent/pi/home"
	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/analytics"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/summarize"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/scheduledjob"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/collect"
	"yishan/apps/cli/internal/workspace"
	workspacesvc "yishan/apps/cli/internal/workspace/service"

	"github.com/rs/zerolog/log"
)

// fileChangeBacklog bounds the file change events waiting for memory indexing.
const fileChangeBacklog = 128

// services holds the feature services. Each one serves RPC methods or a use
// case and depends on stores, infra, state, and the services built before it.
type services struct {
	Models      *agentcatalog.Service
	PiAuth      *pihome.Store
	Preferences *preferences.Service
	Analytics   *analytics.Service
	TokenUsage  tokenusage.Collector
	// AgentUsage records which agents ran in each workspace.
	AgentUsage *collect.UsageTracker
	// Memory is nil when the memory database cannot be opened.
	Memory     *memory.Service
	Projects   *project.Service
	LocalTasks *localtask.Service
	Workspaces *workspacesvc.Service
	Agents     *agentchat.Service
	// NativeAgent serves agentSession.*; nil when the Yishan agent is off.
	NativeAgent *nativeagentsvc.Service
	Terminals   *terminal.Service
	Jobs        *scheduledjob.Runtime
}

func newServices(cfg Config, st stores, in infra, s state, lc *lifecycle) (*services, error) {
	svc := &services{
		Models:      agentcatalog.NewService(),
		Preferences: preferences.NewService(preferences.Deps{Store: st.Preferences}),
		Analytics:   analytics.NewService(analytics.Deps{Store: st.Analytics}),
		TokenUsage:  newTokenUsage(cfg, st, s, lc),
		AgentUsage:  collect.NewUsageTracker(),
		Memory:      newMemory(cfg, st, lc),
	}
	lc.OnStop(agentcatalog.ShutdownShell)
	svc.PiAuth, _ = pihome.NewManagedStore() // A nil store reports unavailable through RPC.
	svc.Projects = project.NewService(project.Deps{
		Store: st.Projects, ListWorkspaces: listProjectWorkspaces(st, s), NodeID: cfg.NodeID,
	})
	svc.LocalTasks = newLocalTasks(cfg, st, in, s, svc)
	svc.Workspaces = newWorkspaces(cfg, st, in, s, svc, lc)
	svc.Projects.SetCheckouts(svc.Workspaces)
	svc.Agents = newAgents(cfg, in, svc, lc)
	svc.NativeAgent = newNativeAgent(cfg, in, st, svc.Workspaces, lc)
	linkWorkspaceAgents(svc.Workspaces, svc.Agents, svc.NativeAgent)
	svc.Terminals = newTerminalService(in, svc.Workspaces)
	indexFileChanges(in, s, svc.Memory, lc)
	jobs, err := newScheduledJobs(cfg, st, svc.Projects, lc)
	if err != nil {
		return nil, err
	}
	svc.Jobs = jobs
	return svc, nil
}

// taskContexts lists Local Task context directories for the memory index.
func (svc *services) taskContexts() memory.TaskContextSource {
	return taskContextSource{tasks: svc.LocalTasks}
}

func (svc *services) refreshTaskContexts() {
	svc.Memory.RefreshTaskContexts(context.Background(), svc.taskContexts())
}

func newTokenUsage(cfg Config, st stores, s state, lc *lifecycle) tokenusage.Collector {
	usage := cfg.TokenUsage
	if usage == nil {
		usage = collect.New(s.Registry, st.TokenUsage, cfg.EnvDir)
	}
	lc.OnStart("token usage scan", func() error { usage.StartStartupScan(); return nil })
	lc.OnStop(usage.Close)
	return usage
}

func newMemory(cfg Config, st stores, lc *lifecycle) *memory.Service {
	mem := initMemoryService(
		cfg.DataDir, memory.LoadConfig(context.Background(), st.Preferences), cfg.WSEndpoint, st.Preferences,
	)
	if mem == nil {
		return nil
	}
	lc.OnStop(func() {
		if err := mem.Close(); err != nil {
			log.Warn().Err(err).Msg("failed to close memory service")
		}
	})
	return mem
}

// listProjectWorkspaces lists a project's live workspace rows with the runtime
// state and health of their open instances applied.
func listProjectWorkspaces(st stores, s state) func(context.Context, string) ([]workspace.Record, error) {
	return func(ctx context.Context, projectID string) ([]workspace.Record, error) {
		records, err := st.Workspaces.ListLiveByProject(ctx, projectID)
		return s.Registry.ApplyRuntime(records), err
	}
}

func newLocalTasks(cfg Config, st stores, in infra, s state, svc *services) *localtask.Service {
	return localtask.NewService(localtask.Deps{
		TaskStore:           st.Tasks,
		Registry:            s.Registry,
		WorkspaceLookup:     st.Workspaces,
		ProjectResolver:     svc.Projects,
		TaskPrefixes:        svc.Projects,
		Events:              in.Events,
		DataDir:             cfg.DataDir,
		TaskContextsChanged: svc.refreshTaskContexts,
		TaskTitleChanged: func(ctx context.Context, taskID string, taskTitle string) {
			svc.Memory.RefreshTaskContextTitle(ctx, svc.taskContexts(), taskID, taskTitle)
		},
	})
}

func newWorkspaces(
	cfg Config, st stores, in infra, s state, svc *services, lc *lifecycle,
) *workspacesvc.Service {
	workspaces := workspacesvc.New(workspacesvc.Deps{
		Registry: s.Registry, Watchers: in.Watcher, PRTracker: s.PRTracker,
		WorkspaceStore: st.Workspaces, PullRequestStore: st.PullRequests, CleanupStore: st.Cleanups,
		Files: in.Files, Git: in.Git, GitHub: in.GitHub, Terminals: in.Terminals, Events: in.Events,
		Memory: svc.Memory, TokenUsage: svc.TokenUsage, Usage: svc.AgentUsage,
		Project: svc.Projects.Project,
		NodeID:  cfg.NodeID, LogFilePath: cfg.LogFilePath,
		WorkspaceAvailabilityChanged: svc.refreshTaskContexts,
		LinkLocalTaskWorkspace: func(ctx context.Context, taskID string, workspaceID string) error {
			_, err := svc.LocalTasks.LinkWorkspace(
				ctx, localtask.LinkWorkspaceParams{TaskID: taskID, WorkspaceID: workspaceID},
			)
			return err
		},
		UnlinkLocalTaskWorkspace: svc.LocalTasks.UnlinkWorkspaceAssociations,
	})
	frontend := workspacesvc.NewWatchEventSink(in.Events)
	in.Watcher.OnFilesChanged(frontend.FilesChanged)
	in.Watcher.OnGitChanged(frontend.GitChanged)
	lc.OnStart("workspace background", func() error { workspaces.StartBackground(); return nil })
	lc.OnStop(workspaces.StopBackground)
	return workspaces
}

func newAgents(cfg Config, in infra, svc *services, lc *lifecycle) *agentchat.Service {
	ctx, cancel := context.WithCancel(context.Background())
	agents := agentchat.NewService(agentchat.Deps{
		Workspace: svc.Workspaces, AgentMgr: in.AgentProcs, ModelList: svc.Models,
		Events: in.Events, Terminals: in.Terminals, AgentLifecycleCtx: ctx, AgentLifecycleCancel: cancel,
		DaemonWSEndpoint: cfg.WSEndpoint, ServerCtx: context.Background(),
	})
	lc.OnStop(agents.Shutdown)
	return agents
}

// linkWorkspaceAgents closes the one cycle in the service graph: the agent
// services read workspaces, and workspace create and close call back into
// them. A closing workspace stops the pi sessions through their two-phase
// cleanup, then the Yishan agent's sessions, which also refuses new ones there
// until the close finishes. native is nil when the Yishan agent is off.
func linkWorkspaceAgents(
	workspaces *workspacesvc.Service, agents *agentchat.Service, native *nativeagentsvc.Service,
) {
	workspaces.SetCreateFollowUp(native) // nil (the agent is off) fails task runs
	workspaces.SetAgentCleanupLifecycle(
		func(ctx context.Context, workspaceID string) (workspacesvc.AgentCleanup, error) {
			handle, err := agents.BeginWorkspaceAgentCleanup(ctx, workspaceID)
			cleanup := workspaceAgentCleanup{service: agents, handle: handle, workspaceID: workspaceID}
			if native != nil {
				cleanup.native = native
				err = errors.Join(err, native.BeginWorkspaceCleanup(ctx, workspaceID))
			}
			return cleanup, err
		},
	)
}

func newTerminalService(in infra, workspaces *workspacesvc.Service) *terminal.Service {
	return terminal.NewService(terminal.Deps{
		Workspace: func(workspaceID string) (string, string, string, error) {
			ws, err := workspaces.GetWorkspace(workspaceID)
			return ws.Path, ws.ProjectID, ws.OrgID, err
		},
		Terminals: in.Terminals,
		Events:    in.Events,
	})
}

// indexFileChanges feeds workspace file changes to memory indexing on its own
// goroutine, so slow indexing never holds up the watcher.
func indexFileChanges(in infra, s state, mem *memory.Service, lc *lifecycle) {
	if mem == nil {
		return
	}
	changes := make(chan watch.FilesChanged, fileChangeBacklog)
	stop, done := make(chan struct{}), make(chan struct{})
	in.Watcher.OnFilesChanged(func(event watch.FilesChanged) {
		if len(event.Paths) == 0 {
			return // a full refresh names no files to index
		}
		select {
		case changes <- event:
		case <-stop:
		default:
			log.Warn().Str("root", event.Root).Msg("memory indexing backlog full; dropping file changes")
		}
	})
	lc.OnStart("memory file indexing", func() error {
		go indexChanges(s, mem, changes, stop, done)
		return nil
	})
	lc.OnStop(func() {
		close(stop)
		<-done
	})
}

func indexChanges(s state, mem *memory.Service, changes <-chan watch.FilesChanged, stop, done chan struct{}) {
	defer close(done)
	for {
		select {
		case <-stop:
			return
		case event := <-changes:
			var projectID string
			if ws, ok := s.Registry.GetByPath(event.Root); ok {
				projectID = ws.ProjectID
			}
			mem.OnWorkspaceFilesChanged(event.Root, projectID, event.Paths)
		}
	}
}

func newScheduledJobs(cfg Config, st stores, projects *project.Service, lc *lifecycle) (*scheduledjob.Runtime, error) {
	runner := agentrun.Runner{DaemonWSEndpoint: cfg.WSEndpoint, Timeout: 5 * time.Minute, Scheduled: true}
	jobs, err := scheduledjob.NewRuntime(scheduledjob.Deps{
		Store: st.Jobs, NodeID: cfg.NodeID,
		ProjectOrganization: func(ctx context.Context, projectID string) (string, bool, error) {
			found, ok, err := projects.Project(ctx, projectID)
			return found.OrganizationID, ok, err
		},
		ProjectPath: func(ctx context.Context, projectID string) string {
			primary, found, err := st.Workspaces.Primary(ctx, projectID, cfg.NodeID)
			if err != nil || !found {
				return ""
			}
			return primary.LocalPath
		},
		RunAgent: func(ctx context.Context, agentKind, prompt, model, projectPath string) (string, error) {
			return runner.Run(ctx, agentKind, model, prompt, projectPath)
		},
	})
	if err != nil {
		return nil, fmt.Errorf("compose scheduled jobs: %w", err)
	}
	lc.OnStart("scheduled jobs", jobs.Start)
	lc.OnStop(jobs.Close)
	return jobs, nil
}

// initMemoryService opens the memory service on <dataDir>/memory/memory.db. A
// failed init is non-fatal: memory features are disabled but the daemon keeps
// running.
func initMemoryService(
	dataDir string, summarizer summarize.Config, daemonWSEndpoint string, preferences preferences.Store,
) *memory.Service {
	dbPath := filepath.Join(dataDir, "memory", "memory.db")
	runner := agentrun.Runner{DaemonWSEndpoint: daemonWSEndpoint}
	memSvc, memErr := memory.NewService(dbPath, summarizer, runner.Run, preferences)
	if memErr != nil {
		log.Warn().Err(memErr).Msg("memory service initialization failed, memory features disabled")
		return nil
	}
	return memSvc
}
