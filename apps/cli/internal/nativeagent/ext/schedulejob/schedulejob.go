// Package schedulejob is the Yishan agent's scheduled job tools: list, create,
// change, delete and run the jobs of a project, and read their runs. They call
// the daemon's scheduled job service directly, so scheduling, timeouts and run
// records are the ones the desktop manages. Sessions that run a scheduled job
// do not get them, so a job cannot schedule more jobs.
package schedulejob

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
)

// Backend is the scheduled job service the tools use; *scheduledjob.Service
// is one.
type Backend interface {
	List(ctx context.Context, req rpc.ScheduledJobListParams) ([]scheduledjob.Job, error)
	Get(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error)
	Create(ctx context.Context, req rpc.ScheduledJobCreateParams) (scheduledjob.Job, error)
	Update(ctx context.Context, req rpc.ScheduledJobUpdateParams) (scheduledjob.Job, error)
	Pause(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error)
	Resume(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error)
	Delete(ctx context.Context, req rpc.ScheduledJobRefParams) (rpc.OKResult, error)
	ListRuns(ctx context.Context, req rpc.ScheduledJobListRunsParams) ([]scheduledjob.Run, error)
	RunNow(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.RunNowResult, error)
}

// sessionProject is the project a session's jobs belong to by default. A
// workspace without a project is a local folder, whose jobs carry its id.
func sessionProject(sc scope.Scope) string {
	if sc.ProjectID != "" {
		return sc.ProjectID
	}
	return sc.WorkspaceID
}

// Extension registers the scheduled job tools for a session working in sc.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	tools := tools{backend: backend, projectID: sessionProject(sc), timezone: LocalTimezone}
	return extension.NamedInlineExtension{
		Name:   "schedule-job",
		Hidden: true,
		Factory: func(api extension.API) error {
			for _, definition := range tools.definitions() {
				api.RegisterTool(definition)
			}
			return nil
		},
	}
}
