package service

import (
	"context"
	"fmt"
	"yishan/apps/cli/internal/events"

	"yishan/apps/cli/internal/workspace"

	"github.com/rs/zerolog/log"
)

// executePlan runs the create engine for a prepared plan and applies the
// rollback policy on failure.
func (s *Service) executePlan(ctx context.Context, prepared workspace.CreatePlan) {
	ExecutePreparedPlan(ctx, PreparedPlan{
		WorkspaceID: prepared.WorkspaceID,
		LocalCreate: prepared.LocalCreate,
	}, ExecutePreparedPlanDependencies{
		Now: nowRFC3339Nano,
		ExecuteLocalCreate: func(ctx context.Context, report workspace.CreateProgressReporter) error {
			return s.executeLocalCreate(ctx, prepared, report)
		},
		PublishProgress: func(event workspace.CreateProgressEvent) {
			s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicWorkspaceCreateProgress, Payload: event})
		},
		PublishFailed: func(failed workspace.FailedEvent) {
			s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicWorkspaceCreateFailed, Payload: failed})
		},
	})
}

// executeLocalCreate runs the local provision pipeline and its finalize
// step (watcher registration, local+cloud record finalization, completion).
func (s *Service) executeLocalCreate(
	ctx context.Context,
	prepared workspace.CreatePlan,
	reportProgress workspace.CreateProgressReporter,
) error {
	return ExecuteLocalCreate(ctx, prepared.WorkspaceID, *prepared.LocalCreate, ExecuteLocalCreateDependencies{
		Now: nowRFC3339Nano,
		CreateWorkspaceWithProgress: func(
			ctx context.Context, req workspace.CreateRequest, report workspace.CreateProgressReporter,
		) (workspace.Workspace, error) {
			return createWorkspace(s.deps.Registry, ctx, req, report)
		},
		RollbackRegistration: func(ctx context.Context) {
			s.rollbackRegistration(ctx, prepared)
		},
		FinalizeLocalCreate: func(ctx context.Context, created workspace.Workspace) error {
			return s.finalizeLocalCreate(ctx, prepared, created)
		},
		PublishProgress: reportProgress,
		PublishCompleted: func(created workspace.Workspace) {
			s.publishCreateCompleted(prepared, created)
		},
	}, reportProgress)
}

func (s *Service) publishCreateCompleted(plan workspace.CreatePlan, created workspace.Workspace) {
	payload := map[string]any{
		"workspaceId":  created.ID,
		"worktreePath": created.Path,
		"lifecycleScriptWarnings": buildHookWarnings(
			plan.LocalCreate.SetupHook,
			created.SetupHookResult,
			s.deps.LogFilePath,
		),
	}
	if s.deps.CreateFollowUp != nil {
		result := s.deps.CreateFollowUp.AfterCreate(plan, created)
		if result.Status != "" {
			payload["taskRunStatus"] = result.Status
		}
		if result.SessionID != "" {
			payload["taskRunSessionId"] = result.SessionID
			payload["taskRunTitle"] = result.Title
		}
	}
	s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicWorkspaceCreateCompleted, Payload: payload})
}

// rollbackRegistration closes the local row when a create fails before a
// worktree exists (provision step failure).
func (s *Service) rollbackRegistration(ctx context.Context, prepared workspace.CreatePlan) {
	s.unlinkLocalTaskWorkspace(ctx, prepared)
	_ = s.MarkClosed(ctx, prepared.WorkspaceID) // Best-effort: rollback continues regardless.
}

// rollbackCreateFailure rolls back a create that reached finalize: closes the
// records and tears down the partially created worktree.
func (s *Service) rollbackCreateFailure(
	ctx context.Context,
	prepared workspace.CreatePlan,
	created workspace.Workspace,
) {
	s.unlinkLocalTaskWorkspace(ctx, prepared)
	if err := s.MarkClosed(ctx, prepared.WorkspaceID); err != nil {
		return
	}

	closeReq := BuildCreateFailureClosePathRequest(created, prepared.LocalCreate.TargetBranch)
	s.cleanupCreateFailure(ctx, closeReq)
}

// cleanupCreateFailure tears down a partially created worktree and clears the
// runtime record, wiring the daemon's side-effect hooks into createflow.
func (s *Service) cleanupCreateFailure(ctx context.Context, closeReq workspace.ClosePathRequest) {
	CleanupLocalWorkspaceCreateFailure(ctx, CleanupDependencies{
		Unwatch:      s.unwatch,
		StopTracking: s.stopTracking,
		RegisterCleanup: func(req workspace.ClosePathRequest) error {
			return s.registerCleanup(CleanupRequest{
				WorkspaceID: req.WorkspaceID, Path: req.Path, Branch: req.Branch,
				RemoveBranch: req.RemoveBranch, ForceWorktree: req.ForceWorktree,
				ForceBranch: req.ForceBranch, PostHook: req.PostHook,
			})
		},
		CloseWorkspacePath: func(ctx context.Context, req workspace.ClosePathRequest) error {
			_, err := s.ClosePath(ctx, req)
			return err
		},
		MarkCleanupFailure: func(workspaceID string, cleanupErr error) error {
			return s.markCleanupFailure(workspaceID, cleanupErr)
		},
		RemoveRegisteredCleanup: func(workspaceID string) error {
			return s.removeCleanup(workspaceID)
		},
		RemoveWorkspaceFromMemory: s.removeFromMemory,
		ClearAgentUsage:           s.clearAgentUsage,
		Warn:                      warnCreateCleanup,
	}, closeReq)
}

// Create handles a workspace.create request: prepare → register (local row)
// → created events → async execution.
// The synchronous part mirrors today's handleWorkspaceCreate; the goroutine
// mirrors executeWorkspaceCreate.
func (s *Service) create(ctx context.Context, command workspace.CreateCommand) (CreateResult, error) {
	prepared, err := s.prepare(ctx, command)
	if err != nil {
		return CreateResult{}, err
	}
	prepared, err = s.reserveAvailableCreate(ctx, prepared)
	if err != nil {
		return CreateResult{}, err
	}
	shouldReleaseReservation := true
	defer func() {
		if shouldReleaseReservation {
			s.releaseCreateReservation(prepared)
		}
	}()
	if err := s.PersistPlan(ctx, prepared); err != nil {
		return CreateResult{}, err
	}
	if err := s.linkLocalTaskWorkspace(ctx, prepared); err != nil {
		s.rollbackRegistration(ctx, prepared)
		return CreateResult{}, err
	}
	s.PublishSnapshotChanged(prepared.OrganizationID, prepared.ProjectID, prepared.WorkspaceID, "created")
	s.deps.Events.Publish(eventbus.Event{Topic: eventbus.TopicWorkspaceCreateStarted, Payload: prepared.StartedEvent})

	go s.execute(context.Background(), prepared)
	shouldReleaseReservation = false

	return CreateResult{
		ID: prepared.WorkspaceID, Status: "pending",
		WorkspaceName: prepared.StartedEvent.WorkspaceName, Branch: prepared.StartedEvent.Branch,
	}, nil
}

func (s *Service) linkLocalTaskWorkspace(ctx context.Context, prepared workspace.CreatePlan) error {
	if prepared.LocalTaskID == "" {
		return nil
	}
	if s.deps.LinkLocalTaskWorkspace == nil {
		return fmt.Errorf("local task workspace linking is unavailable")
	}
	return s.deps.LinkLocalTaskWorkspace(ctx, prepared.LocalTaskID, prepared.WorkspaceID)
}

func (s *Service) unlinkLocalTaskWorkspace(ctx context.Context, prepared workspace.CreatePlan) {
	if prepared.LocalTaskID == "" || s.deps.UnlinkLocalTaskWorkspace == nil {
		return
	}
	_ = s.deps.UnlinkLocalTaskWorkspace(
		ctx,
		prepared.WorkspaceID,
	) // best-effort rollback; the create failure is authoritative
}

func (s *Service) execute(ctx context.Context, prepared workspace.CreatePlan) {
	defer func() {
		if r := recover(); r != nil {
			log.Error().
				Interface("panic", r).
				Str("workspaceId", prepared.WorkspaceID).
				Msg("panic in workspace create execution")
		}
	}()
	defer s.releaseCreateReservation(prepared)
	s.executePlan(ctx, prepared)
}

func (s *Service) finalizeLocalCreate(
	ctx context.Context,
	prepared workspace.CreatePlan,
	created workspace.Workspace,
) error {
	if err := s.WatchAndTrack(created); err != nil {
		log.Warn().Err(err).Str("workspaceId", created.ID).Msg("failed to watch created workspace")
	}
	if err := s.Finalize(ctx, prepared, created); err != nil {
		s.rollbackCreateFailure(ctx, prepared, created)
		return err
	}
	if s.deps.WorkspaceAvailabilityChanged != nil {
		s.deps.WorkspaceAvailabilityChanged()
	}
	s.PublishSnapshotChanged(prepared.OrganizationID, prepared.ProjectID, created.ID, "updated")
	return nil
}
