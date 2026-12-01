package daemon

import (
	modellist "yishan/apps/cli/internal/agent/catalog"

	"github.com/rs/zerolog/log"
)

// Start creates the agent/cleanup lifecycle contexts and starts the
// background tasks owned by the app: file-cache consumer, token-usage startup
// scan, pending-cleanup retry, and the workspace health monitor.
func (a *App) Start() {
	a.startFileCacheConsumer()
	if a.tokenUsage != nil {
		a.tokenUsage.StartStartupScan()
	}
	a.StartCleanupRetry()
	a.StartHealthMonitor()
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

// Close stops the service graph in the daemon's historical shutdown order:
// event hub subscription → PR tracker → token usage → memory → agent
// lifecycle → agent manager → model list shell → cleanup/health background
// tasks → local database.
func (a *App) Close() error {
	if a.events != nil {
		a.events.Unsubscribe(a.fileCacheSubID)
	}
	if a.prTracker != nil {
		a.prTracker.Stop()
	}
	if a.tokenUsage != nil {
		a.tokenUsage.Close()
	}
	if a.memory != nil {
		if err := a.memory.Close(); err != nil {
			log.Warn().Err(err).Msg("failed to close memory service")
		}
	}
	if a.agentSvc != nil {
		a.agentSvc.Shutdown()
	}
	modellist.ShutdownShell()
	if a.cancelCleanup != nil {
		a.cancelCleanup()
	}
	if a.scheduledJobs != nil {
		a.scheduledJobs.Close()
	}
	if a.database != nil {
		if err := a.database.Close(); err != nil {
			log.Warn().Err(err).Msg("failed to close local database")
		}
	}
	return nil
}
