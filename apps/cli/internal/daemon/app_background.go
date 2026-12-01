package daemon

import (
	modellist "yishan/apps/cli/internal/agent/catalog"

	"github.com/rs/zerolog/log"
)

// Start starts the file-cache consumer, token-usage scan, and workspace background loops.
func (a *App) Start() {
	for _, start := range a.startSteps {
		start()
	}
}

func (a *App) startFileCacheConsumer() {
	a.fileCacheSubID = a.files.SubscribeToWorkspaceChanges(a.events, func(worktreePath string, changedPaths []string) {
		if a.memory == nil {
			return
		}
		var projectID string
		if ws, ok := a.registry.GetByPath(worktreePath); ok {
			projectID = ws.ProjectID
		}
		a.memory.OnWorkspaceFilesChanged(worktreePath, projectID, changedPaths)
	})
}

// Close runs the configured shutdown steps in order.
func (a *App) Close() error {
	for _, closeStep := range a.closeSteps {
		closeStep()
	}
	return nil
}

func (a *App) wireLifecycle() {
	a.startSteps = []func(){a.startFileCacheConsumer}
	if a.tokenUsage != nil {
		a.startSteps = append(a.startSteps, a.tokenUsage.StartStartupScan)
	}
	a.startSteps = append(a.startSteps, a.workspaceSvc.StartBackground)
	a.closeSteps = a.workspaceCloseSteps()
	// The scheduler is wired after background work and RPC startup.
	a.closeSteps = append(a.closeSteps, func() {
		if a.scheduledJobs != nil {
			a.scheduledJobs.Close()
		}
	})
	if a.database != nil {
		a.closeSteps = append(a.closeSteps, func() {
			if err := a.database.Close(); err != nil {
				log.Warn().Err(err).Msg("failed to close local database")
			}
		})
	}
}

func (a *App) workspaceCloseSteps() []func() {
	var steps []func()
	if a.events != nil {
		steps = append(steps, func() { a.events.Unsubscribe(a.fileCacheSubID) })
	}
	if a.prTracker != nil {
		steps = append(steps, a.prTracker.Stop)
	}
	if a.tokenUsage != nil {
		steps = append(steps, a.tokenUsage.Close)
	}
	if a.memory != nil {
		steps = append(steps, func() {
			if err := a.memory.Close(); err != nil {
				log.Warn().Err(err).Msg("failed to close memory service")
			}
		})
	}
	if a.agentSvc != nil {
		steps = append(steps, a.agentSvc.Shutdown)
	}
	steps = append(steps, modellist.ShutdownShell)
	if a.workspaceSvc != nil {
		steps = append(steps, a.workspaceSvc.StopBackground)
	}
	return steps
}
