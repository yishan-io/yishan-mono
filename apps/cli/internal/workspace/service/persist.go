package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace"
)

// PublishWorkspaceSnapshotChanged emits the snapshot-changed frontend event
// that drives the desktop's workspace list refresh.
func (s *Service) PublishSnapshotChanged(organizationID string, projectID string, workspaceID string, change string) {
	if strings.TrimSpace(organizationID) == "" || strings.TrimSpace(projectID) == "" ||
		strings.TrimSpace(workspaceID) == "" {
		return
	}
	if s.deps.Events == nil {
		return
	}

	s.deps.Events.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspaceSnapshotChanged,
		Payload: map[string]any{
			"organizationId": organizationID,
			"resource":       "workspace",
			"change":         change,
			"projectId":      projectID,
			"workspaceId":    workspaceID,
		},
	})
}

// PersistPrepared writes the provisioning row for a prepared create before the
// worktree is provisioned, so the workspace survives a crash mid-create.
func (s *Service) PersistPlan(ctx context.Context, prepared workspace.CreatePlan) error {
	if s.deps.Store == nil || prepared.Registration == nil {
		return nil
	}
	row := workspacestore.ProvisioningRow(*prepared.Registration)
	return s.deps.Store.Create(ctx, &row)
}

// Finalize transitions the persisted row to active once the local worktree
// has been provisioned. A missing row (a direct create without project
// registration) is tolerated.
func (s *Service) Finalize(ctx context.Context, prepared workspace.CreatePlan, created workspace.Workspace) error {
	if s.deps.Store == nil || prepared.Registration == nil {
		return nil
	}
	err := s.deps.Store.
		Update(ctx, created.ID, workspacestore.ActiveUpdate(created))
	if err != nil && !errors.Is(err, workspace.ErrNotFound) {
		return err
	}
	return nil
}

// MarkClosed marks the workspace record closed.
func (s *Service) MarkClosed(ctx context.Context, workspaceID string) error {
	if s.deps.Store == nil || strings.TrimSpace(workspaceID) == "" {
		return nil
	}
	err := s.deps.Store.
		Update(ctx, workspaceID, workspacestore.StatusUpdate(workspace.StatusClosed))
	if err != nil && !errors.Is(err, workspace.ErrNotFound) {
		return err
	}
	return nil
}

// persistOpenedProjectPath updates only the local path overlay.
// Snapshot-only entries may not have a local row yet.
func (s *Service) persistOpenedProjectPath(ctx context.Context, workspaceID, path string) error {
	if s.deps.Store == nil {
		return nil
	}
	err := s.deps.Store.
		Update(ctx, workspaceID, workspace.RecordUpdate{LocalPath: &path})
	if err != nil && !errors.Is(err, workspace.ErrNotFound) {
		return fmt.Errorf("persist opened workspace path: %w", err)
	}
	return nil
}

// nowRFC3339Nano formats the current UTC time in the wire protocol's timestamp
// shape.
func nowRFC3339Nano() string {
	return time.Now().UTC().Format(time.RFC3339Nano)
}
