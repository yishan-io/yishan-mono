package service

import (
	"context"
	"errors"
	"time"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace"
)

// PublishSnapshotChanged emits the snapshot-changed frontend event that
// drives the desktop's workspace list refresh. projectID may be empty: a
// closed workspace needs none.
func (s *Service) PublishSnapshotChanged(projectID string, workspaceID string, change string) {
	if workspaceID == "" || s.deps.Events == nil {
		return
	}
	payload := map[string]any{"resource": "workspace", "change": change, "workspaceId": workspaceID}
	if projectID != "" {
		payload["projectId"] = projectID
	}
	s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicWorkspaceSnapshotChanged, Payload: payload})
}

// PersistPrepared writes the provisioning row for a prepared create before the
// worktree is provisioned, so the workspace survives a crash mid-create.
func (s *Service) PersistPlan(ctx context.Context, prepared workspace.CreatePlan) error {
	if s.deps.WorkspaceStore == nil || prepared.Registration == nil {
		return nil
	}
	row := workspacestore.ProvisioningRow(*prepared.Registration)
	return s.deps.WorkspaceStore.Create(ctx, &row)
}

// Finalize transitions the persisted row to active once the local worktree
// has been provisioned. A missing row (a direct create without project
// registration) is tolerated.
func (s *Service) Finalize(ctx context.Context, prepared workspace.CreatePlan, created workspace.Workspace) error {
	if s.deps.WorkspaceStore == nil || prepared.Registration == nil {
		return nil
	}
	err := s.deps.WorkspaceStore.
		Update(ctx, created.ID, workspacestore.ActiveUpdate(created))
	if err != nil && !errors.Is(err, workspace.ErrNotFound) {
		return err
	}
	return nil
}

// MarkClosed marks the workspace record closed.
func (s *Service) MarkClosed(ctx context.Context, workspaceID string) error {
	if s.deps.WorkspaceStore == nil || workspaceID == "" {
		return nil
	}
	err := s.deps.WorkspaceStore.
		Update(ctx, workspaceID, workspacestore.StatusUpdate(workspace.StatusClosed))
	if err != nil && !errors.Is(err, workspace.ErrNotFound) {
		return err
	}
	return nil
}

// nowRFC3339Nano formats the current UTC time in the wire protocol's timestamp
// shape.
func nowRFC3339Nano() string {
	return time.Now().UTC().Format(time.RFC3339Nano)
}
