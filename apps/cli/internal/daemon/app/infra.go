package app

import (
	agentenv "yishan/apps/cli/internal/agent/env"
	agentprocess "yishan/apps/cli/internal/agent/pi/chat/process"
	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/contextlink"
)

// infra holds the technical capabilities. They know no feature types,
// register no RPC methods, and depend only on Config.
type infra struct {
	Events *eventbus.Hub
	Files  *files.FS
	// Watcher watches open workspace roots. Its first listener drops the
	// changed listings from the Files cache.
	Watcher    *watch.Manager
	Git        *git.Client
	GitHub     *github.Client
	Terminals  *terminal.Manager
	AgentProcs *agentprocess.Manager
}

func newInfra(cfg Config, lc *lifecycle) infra {
	files.SetContextLinkName(workspace.ContextLinkName())
	fileSystem := files.NewFS(contextlink.MergeEntries)
	gitClient := git.NewClient()
	watcher := watch.New(watch.Config{Git: gitClient, LinkName: workspace.ContextLinkName()})
	watcher.OnFilesChanged(fileSystem.InvalidateWatched)
	lc.OnStop(watcher.Close)
	return infra{
		Events:     eventbus.NewHub(),
		Files:      fileSystem,
		Watcher:    watcher,
		Git:        gitClient,
		GitHub:     github.NewClient(),
		Terminals:  newTerminalManager(cfg.WSEndpoint),
		AgentProcs: agentprocess.NewManagerWithStderr(cfg.AgentStderr),
	}
}

// newTerminalManager injects the workspace session environment and the daemon
// endpoint into every terminal child.
func newTerminalManager(endpoint string) *terminal.Manager {
	terminals := terminal.NewManager()
	terminals.ConfigureSession(func(base []string, req terminal.StartRequest) []string {
		return agentenv.TerminalSession(base, agentenv.SessionContext{
			WorkspaceID: req.WorkspaceID, ProjectID: req.ProjectID,
			TabID: req.TabID, PaneID: req.PaneID,
		}, endpoint)
	}, agentenv.ManagedBashRCFile())
	return terminals
}
