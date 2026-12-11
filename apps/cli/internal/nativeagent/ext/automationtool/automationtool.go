// Package automationtool is the Yishan agent's automation tools: list,
// create, change, delete, run and test the automations of a project, and
// read their runs. They call the daemon's automation service, so schedules,
// timeouts and run records are the ones the desktop manages. Sessions an
// automation started do not get them, so an automation cannot create more
// automations.
package automationtool

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/rpc"
)

// Backend is the automation service the tools use; *automation.Service is
// one.
type Backend interface {
	List(ctx context.Context, req rpc.AutomationListParams) ([]automation.Automation, error)
	Get(ctx context.Context, req rpc.AutomationRefParams) (automation.Automation, error)
	Create(ctx context.Context, req rpc.AutomationCreateParams) (automation.Automation, error)
	Update(ctx context.Context, req rpc.AutomationUpdateParams) (automation.Automation, error)
	SetStatus(ctx context.Context, req rpc.AutomationSetStatusParams) (automation.Automation, error)
	Delete(ctx context.Context, req rpc.AutomationRefParams) (rpc.OKResult, error)
	ListRuns(ctx context.Context, req rpc.AutomationListRunsParams) ([]automation.Run, error)
	RunNow(ctx context.Context, req rpc.AutomationRefParams) (automation.RunNowResult, error)
	Test(ctx context.Context, req rpc.AutomationTestParams) (automation.RunNowResult, error)
}

// Extension registers the automation tools for a session working in sc;
// their projectId defaults to the session's project.
func Extension(backend Backend, sc scope.Scope) extension.InlineExtension {
	definitions := Tools(backend, sc.ProjectID)
	return extension.NamedInlineExtension{
		Name:   "automation",
		Hidden: true,
		Factory: func(api extension.API) error {
			for _, definition := range definitions {
				api.RegisterTool(definition)
			}
			return nil
		},
	}
}
