package service

import (
	"context"
	"yishan/apps/cli/internal/workspace"
)

type preparedPlan struct {
	WorkspaceID string
	LocalCreate *workspace.CreateRequest
}

type runPlanDeps struct {
	Now                func() string
	ExecuteLocalCreate func(context.Context, workspace.CreateProgressReporter) error
	PublishProgress    func(workspace.CreateProgressEvent)
	PublishFailed      func(workspace.FailedEvent)
}

type localCreateDeps struct {
	Now                         func() string
	CreateWorkspaceWithProgress func(
		context.Context, workspace.CreateRequest, workspace.CreateProgressReporter,
	) (workspace.Workspace, error)
	RollbackRegistration func(context.Context)
	FinalizeLocalCreate  func(context.Context, workspace.Workspace) error
	PublishProgress      func(workspace.CreateProgressEvent)
	PublishCompleted     func(workspace.Workspace)
}

func runPlan(ctx context.Context, plan preparedPlan, deps runPlanDeps) {
	reportProgress := func(event workspace.CreateProgressEvent) {
		if deps.PublishProgress != nil {
			deps.PublishProgress(event)
		}
	}

	reportFailed := func(message string) {
		reportProgress(failedProgressEvent(plan.WorkspaceID, message, deps.Now))
		if deps.PublishFailed != nil {
			deps.PublishFailed(workspace.FailedEvent{WorkspaceID: plan.WorkspaceID, Message: message})
		}
	}

	if plan.LocalCreate != nil && deps.ExecuteLocalCreate != nil {
		if err := deps.ExecuteLocalCreate(ctx, reportProgress); err != nil {
			reportFailed(err.Error())
		}
	}
}

func runLocalCreate(
	ctx context.Context,
	workspaceID string,
	req workspace.CreateRequest,
	deps localCreateDeps,
	reportProgress workspace.CreateProgressReporter,
) error {
	created, err := deps.CreateWorkspaceWithProgress(ctx, req, reportProgress)
	if err != nil {
		if deps.RollbackRegistration != nil {
			deps.RollbackRegistration(ctx)
		}
		return err
	}
	if deps.FinalizeLocalCreate != nil {
		if err := deps.FinalizeLocalCreate(ctx, created); err != nil {
			return err
		}
	}
	if reportProgress != nil {
		reportProgress(completedProgressEvent(created.ID, deps.Now))
	}
	if deps.PublishCompleted != nil {
		deps.PublishCompleted(created)
	}
	return nil
}

func failedProgressEvent(workspaceID string, message string, now func() string) workspace.CreateProgressEvent {
	createdAt := ""
	if now != nil {
		createdAt = now()
	}
	return workspace.CreateProgressEvent{
		WorkspaceID: workspaceID,
		StepID:      "complete",
		Label:       "Prepare workspace",
		Status:      workspace.CreateProgressFailed,
		Message:     message,
		CreatedAt:   createdAt,
	}
}

func completedProgressEvent(workspaceID string, now func() string) workspace.CreateProgressEvent {
	createdAt := ""
	if now != nil {
		createdAt = now()
	}
	return workspace.CreateProgressEvent{
		WorkspaceID: workspaceID,
		StepID:      "complete",
		Label:       "Prepare workspace",
		Status:      workspace.CreateProgressCompleted,
		CreatedAt:   createdAt,
	}
}
