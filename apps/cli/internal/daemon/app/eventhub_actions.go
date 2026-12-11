package app

import (
	"context"

	"yishan/apps/cli/internal/automation/actions/delegation"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace"
	workspacesvc "yishan/apps/cli/internal/workspace/service"
)

// delegateWorkspaces creates the workspaces of delegate runs, as the
// workspace RPC does, and waits for them.
type delegateWorkspaces struct {
	workspaces *workspacesvc.Service
	events     *eventbus.Hub
}

func (d delegateWorkspaces) create(ctx context.Context, req delegation.Request) (delegation.Created, error) {
	subscription, events := d.events.Subscribe()
	defer d.events.Unsubscribe(subscription)
	accepted, err := d.workspaces.Create(ctx, workspace.CreateCommand{
		ProjectID: req.ProjectID, WorkspaceName: req.Name, Branch: req.Branch, SourceBranch: req.SourceBranch,
		TaskRun: &workspace.TaskRunConfig{AgentKind: req.AgentKind, Prompt: req.Prompt, Model: req.Model},
	})
	if err != nil {
		return delegation.Created{}, err
	}
	created, err := waitForCreated(ctx, events, accepted.ID)
	return delegation.Created{
		WorkspaceID: accepted.ID, SessionID: created.TaskRunSessionID, TaskRunStatus: created.TaskRunStatus,
	}, err
}
