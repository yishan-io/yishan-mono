package daemon

import (
	"context"
	"fmt"
	"time"

	agentrun "yishan/apps/cli/internal/agent/run"
	nodeproject "yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/scheduledjob"
)

func (a *App) wireScheduledJobs(cfg Config, projects *nodeproject.Service) error {
	runtime, err := newScheduledJobRuntime(cfg, a.stores, projects)
	if err != nil {
		return fmt.Errorf("compose scheduled jobs: %w", err)
	}
	a.scheduledJobs = runtime
	runtime.Register(a.router)
	if err := runtime.Start(); err != nil {
		return fmt.Errorf("start scheduled jobs: %w", err)
	}
	return nil
}

// newScheduledJobRuntime wires the scheduled job service and scheduler.
func newScheduledJobRuntime(cfg Config, st stores, projectSvc *nodeproject.Service) (*scheduledjob.Runtime, error) {
	runner := agentrun.Runner{DaemonWSEndpoint: cfg.WSEndpoint, Timeout: 5 * time.Minute, Scheduled: true}
	return scheduledjob.NewRuntime(scheduledjob.Deps{
		Store: st.Jobs, NodeID: cfg.NodeID,
		ProjectOrganization: func(ctx context.Context, projectID string) (string, bool, error) {
			project, found, err := projectSvc.Project(ctx, projectID)
			return project.OrganizationID, found, err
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
}
