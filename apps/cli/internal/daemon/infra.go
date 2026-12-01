package daemon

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
	Files  *files.Service
	// Watcher watches open workspace roots. Its first listener drops the
	// changed listings from the Files cache.
	Watcher    *watch.Manager
	Git        *git.Client
	GitHub     *github.Client
	Terminals  *terminal.Manager
	AgentProcs *agentprocess.Manager
}

func newInfra(cfg Config, lc *lifecycle) infra {
	fileService := files.New(contextlink.MergeEntries)
	gitService := git.NewClient()
	watcher := watch.New(watch.Config{Git: gitService, LinkName: workspace.ContextLinkName})
	watcher.OnFilesChanged(fileService.InvalidateWatched)
	lc.OnStop(watcher.Close)
	return infra{
		Events:     eventbus.NewHub(),
		Files:      fileService,
		Watcher:    watcher,
		Git:        gitService,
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
			WorkspaceID: req.WorkspaceID, ProjectID: req.ProjectID, OrgID: req.OrgID,
			TabID: req.TabID, PaneID: req.PaneID,
		}, endpoint)
	}, agentenv.ManagedBashRCFile())
	return terminals
}
