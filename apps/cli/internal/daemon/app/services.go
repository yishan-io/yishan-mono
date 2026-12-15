package app

import (
	"context"
	"path/filepath"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/extract"
	"yishan/apps/cli/internal/nativeagent"

	agentcatalog "yishan/apps/cli/internal/agent/catalog"
	"yishan/apps/cli/internal/agent/claudesettings"
	"yishan/apps/cli/internal/agent/points"
	"yishan/apps/cli/internal/agent/recent"
	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/analytics"
	"yishan/apps/cli/internal/automation"
	githubsource "yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/browser"
	"yishan/apps/cli/internal/computeruse"
	"yishan/apps/cli/internal/computeruse/ocu"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/nativeagent/defaultmodel"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
	"yishan/apps/cli/internal/nativeagent/skillstore"
	"yishan/apps/cli/internal/preferences"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/sandbox"
	"yishan/apps/cli/internal/subscriptionusage"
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
	Preferences *preferences.Service
	// Skills serves skill.*: the skills every Yishan agent session loads.
	Skills *skillstore.Store
	// DefaultModel serves the Yishan agent's default model.
	DefaultModel *defaultmodel.Service
	Analytics    *analytics.Service
	TokenUsage   tokenusage.Collector
	// Memory is nil when the memory database cannot be opened.
	Memory *memory.Service
	// MemoryExtraction reads sessions and task outcomes into memory; nil
	// without the agent.
	MemoryExtraction *extract.Runner
	Projects         *project.Service
	LocalTasks       *localtask.Service
	Workspaces       *workspacesvc.Service
	// NativeAgent serves agentSession.*; nil when the Yishan agent is off.
	NativeAgent *nativeagentsvc.Service
	// NativeAgentOff is why the Yishan agent is off; nil when it is on or
	// was not asked for.
	NativeAgentOff error
	// SideQuestions keeps the questions asked beside agent chats.
	SideQuestions *sidequestion.Service
	// Points keeps the points of agent chats; nil only in MethodTable.
	Points      *points.Service
	Terminals   *terminal.Service
	Automations *automation.Service
	// Webhooks keeps this node's webhooks and takes the requests sent to them.
	Webhooks *webhook.Service
	// GitHub installs webhooks on GitHub and takes their deliveries.
	GitHub *githubsource.Service
	// Browser runs agents' browser requests on the desktop app's tabs.
	Browser *browser.Service
	// ComputerUse installs open-computer-use; nil without a tools dir.
	ComputerUse *computeruse.Service
	// Recent lists a folder's past sessions of every agent.
	Recent *recent.Service
	// SubscriptionUsage keeps the Claude and Codex subscription usage.
	SubscriptionUsage *subscriptionusage.Service
	// Sandbox limits or records where agents write and which domains they reach.
	Sandbox *sandbox.Service
}

func newServices(cfg Config, st stores, in infra, s state, lc *lifecycle) (*services, error) {
	switches := widgetSwitches{}
	svc := &services{
		Models:       agentcatalog.NewService(),
		Preferences:  preferences.NewService(preferences.Deps{Store: st.Preferences, OnSet: switches.onSet}),
		DefaultModel: defaultmodel.NewService(st.Preferences),
		Analytics:    analytics.NewService(analytics.Deps{Store: st.Analytics}),
		TokenUsage:   newTokenUsage(cfg, st, s, lc),
		Browser:      browser.NewService(),
		ComputerUse:  newComputerUse(cfg, st),
		Sandbox:      newSandbox(cfg, in, st, lc),
	}
	lc.OnStop(agentcatalog.ShutdownShell)
	svc.Skills = skillstore.New(cfg.AgentHome, "")
	svc.Projects = project.NewService(project.Deps{
		Store: st.Projects, ListWorkspaces: listProjectWorkspaces(st, s), NodeID: cfg.NodeID,
	})
	svc.Memory = newMemory(cfg, st, svc, lc)
	svc.LocalTasks = newLocalTasks(cfg, st, in, s, svc)
	svc.Workspaces = newWorkspaces(cfg, st, in, s, svc, lc)
	svc.Projects.SetCheckouts(svc.Workspaces)
	hub, err := newEventHub(cfg, in, st, svc)
	if err != nil {
		return nil, err
	}
	var usageAgent *subscriptionAgent
	svc.SubscriptionUsage, usageAgent = newSubscriptionUsage(cfg, in, lc)
	switches[usageWidgetKey] = svc.SubscriptionUsage.SetEnabled
	var agent *nativeagent.Agent
	svc.NativeAgent, agent, svc.NativeAgentOff = newNativeAgent(cfg, in, st, svc, lc)
	usageAgent.agent.Store(agent)
	svc.MemoryExtraction = newMemoryExtraction(svc, agent, lc)
	svc.Recent = newRecentSessions(agent, in.Terminals)
	svc.SideQuestions = newSideQuestions(st, in, svc.NativeAgent, lc)
	svc.Points = newPoints(st, in, svc, agent, lc)
	linkWorkspaceAgents(svc)
	svc.Terminals = newTerminalService(in, svc.Workspaces)
	switches[portsWidgetKey] = in.Terminals.SetPortScanEnabled
	startPullRequestAutoFix(s, in, st, svc.NativeAgent)
	switches.loadStored(context.Background(), st.Preferences)
	indexFileChanges(in, s, svc.Memory, lc)
	reconcileMemoryOnStart(st, svc, lc)
	startEventHub(hub, lc)
	return svc, nil
}

// taskContexts lists Local Task context directories for the memory index.
func (svc *services) taskContexts() memory.TaskContextSource {
	return taskContextSource{tasks: svc.LocalTasks}
}

func (svc *services) refreshTaskContexts() {
	svc.Memory.RefreshTaskContexts(context.Background(), svc.taskContexts())
}

// indexTaskDocument re-indexes a written Task Context document.
func (svc *services) indexTaskDocument(path string) {
	if svc.Memory == nil {
		return
	}
	if err := svc.Memory.OnFileChanged(path, "", ""); err != nil {
		log.Warn().Err(err).Str("path", path).Msg("failed to index Task Context document")
	}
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
		DocumentChanged: svc.indexTaskDocument,
		TaskFinished:    svc.extractOutcome,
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
		LinkLocalTaskWorkspace: func(ctx context.Context, taskID string, workspaceID string) error {
			_, err := svc.LocalTasks.LinkWorkspace(
				ctx, localtask.LinkWorkspaceParams{TaskID: taskID, WorkspaceID: workspaceID},
			)
			return err
		},
		UnlinkLocalTaskWorkspace: svc.LocalTasks.UnlinkWorkspaceAssociations,
		ClaudeOpensInTerminal:    claudeOpensInTerminal(st),
	})
	frontend := workspacesvc.NewWatchEventSink(in.Events)
	in.Watcher.OnFilesChanged(frontend.FilesChanged)
	in.Watcher.OnGitChanged(frontend.GitChanged)
	lc.OnStart("workspace background", func() error { workspaces.StartBackground(); return nil })
	lc.OnStop(workspaces.StopBackground)
	return workspaces
}

// claudeOpensInTerminal reads the desktop's Claude Code setting at each task
// run, so a change applies to the next one.
func claudeOpensInTerminal(st stores) func(context.Context) bool {
	if st.Preferences == nil { // a nil store must not become a non-nil interface
		return nil
	}
	return func(ctx context.Context) bool { return claudesettings.OpensInTerminal(ctx, st.Preferences) }
}

// linkWorkspaceAgents closes the one cycle in the service graph: the agent
// service reads workspaces, and workspace create and close call back into it.
// A closing workspace stops the Yishan agent's sessions there, which also
// refuses new ones until the close finishes. native is nil when the Yishan
// agent is off.
func linkWorkspaceAgents(svc *services) {
	workspaces, native := svc.Workspaces, svc.NativeAgent
	workspaces.SetCreateFollowUp(native) // nil (the agent is off) fails task runs
	if native == nil {
		return
	}
	workspaces.SetAgentCleanupLifecycle(
		func(ctx context.Context, workspaceID string) (workspacesvc.AgentCleanup, error) {
			cleanup := workspaceAgentCleanup{
				workspaceID: workspaceID, native: native, sideQuestions: svc.SideQuestions, points: svc.Points,
			}
			return cleanup, native.BeginWorkspaceCleanup(ctx, workspaceID)
		},
	)
}

// newSideQuestions keeps side questions and lets the agent's open chats answer them.
func newSideQuestions(
	st stores, in infra, native *nativeagentsvc.Service, lc *lifecycle,
) *sidequestion.Service {
	deps := sidequestion.Deps{Store: st.SideQuestions, Events: in.Events}
	if native != nil { // a nil service must not become a non-nil interface
		deps.Chats = native
	}
	service := sidequestion.NewService(deps)
	lc.OnStart("side questions", func() error { return service.Start(context.Background()) })
	lc.OnStop(service.Shutdown) // registered after the agent, so it stops before the chats
	return service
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

// newComputerUse keeps open-computer-use in the tools dir; nil without one.
func newComputerUse(cfg Config, st stores) *computeruse.Service {
	if cfg.ToolsDir == "" {
		return nil
	}
	return computeruse.NewService(computeruse.Deps{
		Installer:   ocu.NewInstaller(filepath.Join(cfg.ToolsDir, ocu.ServerName)),
		Preferences: st.Preferences,
	})
}
