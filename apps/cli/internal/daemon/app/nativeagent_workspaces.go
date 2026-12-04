package app

import (
	"context"
	"errors"
	"fmt"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	eventbus "yishan/apps/cli/internal/events"
	workspacetool "yishan/apps/cli/internal/nativeagent/ext/workspace"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacesvc "yishan/apps/cli/internal/workspace/service"
)

// workspaceCreateTimeout bounds how long workspace_create waits for a
// workspace, whose setup script may run long.
const workspaceCreateTimeout = 10 * time.Minute

// agentWorkspaces is what the Yishan agent's workspace tools do: the same
// services the workspace RPC methods use.
type agentWorkspaces struct {
	projects   *project.Service
	workspaces *workspacesvc.Service
	events     *eventbus.Hub
}

func (a agentWorkspaces) List(ctx context.Context, organizationID string) ([]workspace.Record, error) {
	projects, err := a.projects.ListWithWorkspaces(ctx, rpc.ProjectListWithWorkspacesParams{
		OrganizationID: organizationID,
	})
	if err != nil {
		return nil, err
	}
	var records []workspace.Record
	for _, withWorkspaces := range projects {
		records = append(records, withWorkspaces.Workspaces...)
	}
	return records, nil
}

// Create creates the workspace and waits for its creation to complete, as
// `yishan workspace create` does.
func (a agentWorkspaces) Create(ctx context.Context, req workspacetool.CreateRequest) (workspacetool.Created, error) {
	subscription, events := a.events.Subscribe()
	defer a.events.Unsubscribe(subscription)
	command := workspace.CreateCommand{
		OrganizationID: req.OrganizationID, ProjectID: req.ProjectID, WorkspaceName: req.Name,
		Branch: req.Branch, SourceBranch: req.SourceBranch,
	}
	if req.TaskRunPrompt != "" {
		command.TaskRun = &workspace.TaskRunConfig{
			AgentKind: agentkind.Yishan, Prompt: req.TaskRunPrompt, Model: req.TaskRunModel,
		}
	}
	accepted, err := a.workspaces.Create(ctx, command)
	if err != nil {
		return workspacetool.Created{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, workspaceCreateTimeout)
	defer cancel()
	return waitForCreated(ctx, events, accepted.ID)
}

func waitForCreated(
	ctx context.Context,
	events <-chan eventbus.Event,
	workspaceID string,
) (workspacetool.Created, error) {
	for {
		select {
		case <-ctx.Done():
			return workspacetool.Created{}, fmt.Errorf("workspace %s did not finish creating: %w; inspect "+
				"workspace and run state before retrying", workspaceID, ctx.Err())
		case event, ok := <-events:
			if !ok {
				return workspacetool.Created{}, errors.New("the daemon stopped while creating a workspace")
			}
			if created, done, err := createOutcome(event, workspaceID); done {
				return created, err
			}
		}
	}
}

// createOutcome reads a create completion or failure of workspaceID; done is
// false for any other event.
func createOutcome(event eventbus.Event, workspaceID string) (workspacetool.Created, bool, error) {
	switch event.Topic {
	case eventbus.TopicWorkspaceCreateFailed:
		failed, ok := event.Payload.(workspace.FailedEvent)
		if !ok || failed.WorkspaceID != workspaceID {
			return workspacetool.Created{}, false, nil
		}
		return workspacetool.Created{}, true, fmt.Errorf("workspace %s creation failed: %s; inspect workspace "+
			"and run state before retrying", workspaceID, failed.Message)
	case eventbus.TopicWorkspaceCreateCompleted:
		payload, ok := event.Payload.(map[string]any)
		if !ok || payload["workspaceId"] != workspaceID {
			return workspacetool.Created{}, false, nil
		}
		text := func(key string) string { value, _ := payload[key].(string); return value }
		return workspacetool.Created{
			WorkspaceID: workspaceID, LocalPath: text("worktreePath"), TaskRunStatus: text("taskRunStatus"),
			TaskRunSessionID: text("taskRunSessionId"), TaskRunTitle: text("taskRunTitle"),
		}, true, nil
	}
	return workspacetool.Created{}, false, nil
}

func (a agentWorkspaces) Close(ctx context.Context, workspaceID string) (workspacetool.Closed, error) {
	result, err := a.workspaces.Close(ctx, workspace.CloseCommand{WorkspaceID: workspaceID})
	if err != nil {
		return workspacetool.Closed{}, err
	}
	return workspacetool.Closed{ID: result.Workspace.ID, Status: result.Workspace.Status}, nil
}
