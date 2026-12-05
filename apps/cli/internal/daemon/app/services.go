package app

import (
	"context"
	"errors"
	"fmt"
	"yishan/apps/cli/internal/memory/extract"
	"yishan/apps/cli/internal/nativeagent"

	agentcatalog "yishan/apps/cli/internal/agent/catalog"
	agentchat "yishan/apps/cli/internal/agent/pi/chat"
	pihome "yishan/apps/cli/internal/agent/pi/home"
	agentrun "yishan/apps/cli/internal/agent/run"
	"yishan/apps/cli/internal/analytics"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/scheduledjob"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/collect"
	"yishan/apps/cli/internal/workspace"
	workspacesvc "yishan/apps/cli/internal/workspace/service"
)

// services holds the feature services. Each one serves RPC methods or a use
// case and depends on stores, infra, state, and the services built before it.
type services struct {
	Models      *agentcatalog.Service
	PiAuth      *pihome.Store
	Preferences *preferences.Service
	Analytics   *analytics.Service
	TokenUsage  tokenusage.Collector
	// Memory is nil when the memory database cannot be opened.
	Memory *memory.Service
	// MemoryExtraction reads sessions and task outcomes into memory; nil
	// without the agent.
	MemoryExtraction *extract.Runner
	Projects         *project.Service
	LocalTasks       *localtask.Service
	Workspaces       *workspacesvc.Service
	Agents           *agentchat.Service
	// NativeAgent serves agentSession.*; nil when the Yishan agent is off.
	NativeAgent *nativeagentsvc.Service
	// NativeAgentOff is why the Yishan agent is off; nil when it is on or
	// was not asked for.
	NativeAgentOff error
	Terminals      *terminal.Service
	Jobs           *scheduledjob.Runtime
}

func newServices(cfg Config, st stores, in infra, s state, lc *lifecycle) (*services, error) {
	svc := &services{
		Models:      agentcatalog.NewService(),
		Preferences: preferences.NewService(preferences.Deps{Store: st.Preferences}),
		Analytics:   analytics.NewService(analytics.Deps{Store: st.Analytics}),
		TokenUsage:  newTokenUsage(cfg, st, s, lc),
	}
	lc.OnStop(agentcatalog.ShutdownShell)
	svc.PiAuth, _ = pihome.NewManagedStore() // A nil store reports unavailable through RPC.
	svc.Projects = project.NewService(project.Deps{
		Store: st.Projects, ListWorkspaces: listProjectWorkspaces(st, s), NodeID: cfg.NodeID,
	})
	svc.Memory = newMemory(cfg, st, svc, lc)
	svc.LocalTasks = newLocalTasks(cfg, st, in, s, svc)
	svc.Workspaces = newWorkspaces(cfg, st, in, s, svc, lc)
	svc.Projects.SetCheckouts(svc.Workspaces)
	svc.Agents = newAgents(cfg, in, svc, lc)
	var agent *nativeagent.Agent
	svc.NativeAgent, agent, svc.NativeAgentOff = newNativeAgent(cfg, in, st, svc, lc)
	svc.MemoryExtraction = newMemoryExtraction(svc, agent, lc)
	linkWorkspaceAgents(svc.Workspaces, svc.Agents, svc.NativeAgent)
	svc.Terminals = newTerminalService(in, svc.Workspaces)
	indexFileChanges(in, s, svc.Memory, lc)
	reconcileMemoryOnStart(st, svc, lc)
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
		usage = collect.New(s.Registry, st.TokenUsage, cfg.CacheDir)
	}
	lc.OnStart("token usage scan", func() error { usage.StartStartupScan(); return nil })
	lc.OnStop(usage.Close)
	return usage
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
		TaskFinished: svc.extractOutcome,
	})
}

func newWorkspaces(
	cfg Config, st stores, in infra, s state, svc *services, lc *lifecycle,
) *workspacesvc.Service {
	workspaces := workspacesvc.New(workspacesvc.Deps{
		Registry: s.Registry, Watchers: in.Watcher, PRTracker: s.PRTracker,
		WorkspaceStore: st.Workspaces, PullRequestStore: st.PullRequests, CleanupStore: st.Cleanups,
		Files: in.Files, Git: in.Git, GitHub: in.GitHub, Terminals: in.Terminals, Events: in.Events,
		Memory: svc.Memory, TokenUsage: svc.TokenUsage,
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
		Workspace: func(workspaceID string) (string, string, error) {
			ws, err := workspaces.GetWorkspace(workspaceID)
			return ws.Path, ws.ProjectID, err
		},
		Terminals: in.Terminals,
		Events:    in.Events,
	})
}

func newScheduledJobs(cfg Config, st stores, projects *project.Service, lc *lifecycle) (*scheduledjob.Runtime, error) {
	// The job's timeout reaches the runner as ctx's deadline.
	runner := agentrun.Runner{DaemonWSEndpoint: cfg.WSEndpoint, Scheduled: true}
	jobs, err := scheduledjob.NewRuntime(scheduledjob.Deps{
		Store: st.Jobs, NodeID: cfg.NodeID,
		ProjectExists: func(ctx context.Context, projectID string) (bool, error) {
			_, ok, err := projects.Project(ctx, projectID)
			return ok, err
		},
		ProjectPath: func(ctx context.Context, projectID string) string {
			primary, found, err := st.Workspaces.Primary(ctx, projectID, cfg.NodeID)
			if err != nil || !found {
				return ""
			}
			return primary.LocalPath
		},
		RunAgent: func(ctx context.Context, req scheduledjob.AgentRequest) (scheduledjob.AgentRun, error) {
			output, err := runner.Run(ctx, req.AgentKind, req.Model, req.Prompt, req.ProjectPath)
			return scheduledjob.AgentRun{Output: output}, err
		},
	})
	if err != nil {
		return nil, fmt.Errorf("compose scheduled jobs: %w", err)
	}
	lc.OnStart("scheduled jobs", jobs.Start)
	lc.OnStop(jobs.Close)
	return jobs, nil
}
