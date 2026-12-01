package service

import (
	"context"
	"fmt"
	"strings"
	"time"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/application"
	"yishan/apps/cli/internal/workspace/instance"

	"github.com/rs/zerolog/log"
)

// nowRFC3339Nano formats the current UTC time in the wire protocol's timestamp
// shape. It is the Now dependency for the application Service.
func nowRFC3339Nano() string {
	return time.Now().UTC().Format(time.RFC3339Nano)
}

// appDeps implements the application port interfaces (Environment,
// WorkspaceRecords, Instances, Relay, Events) with the services layer's
// dependencies (manager, API client, SQLite store, relay client, event hub,
// watchers, PR tracker). The application Service owns orchestration; appDeps
// owns the mechanisms. This keeps the application package free of daemon and
// transport types.
type appDeps struct {
	s *Service
}

// newWorkspaceApplicationService wires the application Service for the
// services layer.
func (s *Service) newAppService() *application.Service {
	deps := &appDeps{s: s}
	return application.New(application.Dependencies{
		Records:                      deps,
		Instances:                    deps,
		WorkspaceAvailabilityChanged: s.deps.WorkspaceAvailabilityChanged,
		UnlinkLocalTaskWorkspace: func(ctx context.Context, workspaceID string) error {
			if s.deps.UnlinkLocalTaskWorkspace == nil {
				return nil
			}
			return s.deps.UnlinkLocalTaskWorkspace(ctx, workspaceID)
		},
		BeginAgentCleanup: func(ctx context.Context, workspaceID string) (application.AgentCleanup, error) {
			if s.deps.BeginAgentCleanup == nil {
				return nil, nil
			}
			return s.deps.BeginAgentCleanup(ctx, workspaceID)
		},
		SyncUsage: func(source string) {
			if s.deps.TokenUsage != nil {
				s.deps.TokenUsage.SyncNow(source)
			}
		},
		RegisterCleanup: s.registerCleanup,
		RemoveCleanup:   s.removeCleanup,
		ClaimAgentSummary: func(workspaceID string) (bool, error) {
			if s.deps.CleanupStore == nil {
				return false, nil
			}
			return s.deps.CleanupStore.ClaimAgentSummary(workspaceID)
		},
		MarkCleanupFailure: s.markCleanupFailure,
		SummarizeAgents: func(workspaceID string, req workspace.CloseCommand) {
			s.summarizeUsedAgents(workspaceID, req)
		},
		ClearAgentUsage: s.clearAgentUsage,
	})
}

// ---- Environment ----

// listCreateProjects reads the organization's projects from the local store, which
// is the source of truth for project metadata.
func (s *Service) listCreateProjects(ctx context.Context, organizationID string) ([]application.Project, error) {
	if s.deps.ListProjects == nil {
		return nil, fmt.Errorf("load project metadata: project storage is not available")
	}
	stored, err := s.deps.ListProjects(ctx, organizationID)
	if err != nil {
		return nil, fmt.Errorf("load project metadata: %w", err)
	}
	projects := make([]application.Project, 0, len(stored))
	for _, project := range stored {
		projects = append(projects, application.Project{
			ID: project.ID, RepoKey: stringValue(project.RepoKey), RepoURL: stringValue(project.RepoURL),
			SetupScript: project.SetupScript, ContextEnabled: project.ContextEnabled,
		})
	}
	return projects, nil
}

func (s *Service) localWorkspaceRecords(ctx context.Context, projectID string) ([]workspace.Record, error) {
	if s.deps.Database == nil {
		return []workspace.Record{}, nil
	}
	rows, err := sqlite.NewWorkspaceStore(s.deps.Database).ListLiveByProject(ctx, projectID)
	if err != nil {
		return nil, fmt.Errorf("load local project workspaces: %w", err)
	}
	records := make([]workspace.Record, 0, len(rows))
	for _, row := range rows {
		records = append(records, sqlite.WorkspaceToDomain(row))
	}
	return records, nil
}

func stringValue(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func (d *appDeps) ClosePersisted(ctx context.Context, workspaceID string) error {
	return d.s.MarkClosed(ctx, workspaceID)
}

func (d *appDeps) StopWorkspaceTerminals(workspaceID string) []string {
	return d.s.stopWorkspaceTerminals(workspaceID)
}

func (d *appDeps) CloseWorkspace(ctx context.Context, req workspace.CloseCommand) (workspace.CloseResult, error) {
	return d.s.closeWorkspace(ctx, req)
}

func (d *appDeps) CloseWorkspacePath(
	ctx context.Context,
	req workspace.ClosePathRequest,
) (workspace.CloseResult, error) {
	return d.s.ClosePath(ctx, req)
}

func (d *appDeps) SetState(workspaceID string, state instance.State, health instance.Health) error {
	return d.s.deps.Registry.SetState(workspaceID, state, health)
}
func (d *appDeps) Get(workspaceID string) (workspace.Workspace, error) {
	if d.s.deps.Registry == nil {
		return workspace.Workspace{}, fmt.Errorf("workspace runtime is unavailable")
	}
	return d.s.GetWorkspace(workspaceID)
}

func (d *appDeps) RemoveFromMemory(workspaceID string) { d.s.removeFromMemory(workspaceID) }

func (s *Service) removeFromMemory(workspaceID string) {
	if s.deps.Registry != nil {
		s.deps.Registry.Remove(workspaceID)
	}
}

func (d *appDeps) WatchAndTrack(ws workspace.Workspace) error {
	return d.s.WatchAndTrack(ws)
}

func (d *appDeps) Unwatch(path string) { d.s.unwatch(path) }

func (s *Service) unwatch(path string) {
	if s.deps.Watchers != nil {
		s.deps.Watchers.Unwatch(path)
	}
}

func (d *appDeps) StopTracking(workspaceID string) { d.s.stopTracking(workspaceID) }

func (s *Service) stopTracking(workspaceID string) {
	if s.deps.PRTracker != nil {
		s.deps.PRTracker.StopTracking(workspaceID)
	}
}

func buildHookWarnings(command string, result *workspace.HookResult, logFilePath string) []any {
	warnings := []any{}
	if result != nil && result.Error != "" {
		warnings = append(warnings, hookResultToWarning("setup", command, result, logFilePath))
	}
	return warnings
}

func hookResultToWarning(
	scriptKind string,
	command string,
	hr *workspace.HookResult,
	logFilePath string,
) map[string]any {
	var exitCode any
	if hr.ExitCode >= 0 {
		exitCode = hr.ExitCode
	}

	timedOut := false
	if hr.Error != "" {
		timedOut = strings.Contains(hr.Error, "timed out")
	}

	var logFileValue any
	if logFilePath != "" {
		logFileValue = logFilePath
	}

	return map[string]any{
		"scriptKind":    scriptKind,
		"timedOut":      timedOut,
		"message":       hr.Error,
		"command":       command,
		"stdoutExcerpt": hr.Stdout,
		"stderrExcerpt": hr.Stderr,
		"exitCode":      exitCode,
		"signal":        nil,
		"logFilePath":   logFileValue,
	}
}

func (s *Service) registerCleanup(req application.CleanupRequest) error {
	if s.deps.CleanupStore == nil {
		return nil
	}
	return s.deps.CleanupStore.Add(sqlite.PendingWorkspaceCleanup{
		WorkspaceID: req.WorkspaceID, Path: req.Path, Branch: req.Branch,
		RemoveBranch: req.RemoveBranch, ForceWorktree: req.ForceWorktree,
		ForceBranch: req.ForceBranch, PostHook: req.PostHook, AgentSummaryDone: req.AgentSummaryDone,
	})
}

func (s *Service) removeCleanup(workspaceID string) error {
	if s.deps.CleanupStore == nil {
		return nil
	}
	return s.deps.CleanupStore.Remove(workspaceID)
}

func (s *Service) markCleanupFailure(workspaceID string, cleanupErr error) error {
	if s.deps.CleanupStore == nil {
		return nil
	}
	return s.deps.CleanupStore.MarkFailure(workspaceID, cleanupErr)
}

func warnCreateCleanup(workspaceID, path, message string, err error) {
	entry := log.Warn().Err(err).Str("workspaceId", workspaceID)
	if strings.TrimSpace(path) != "" {
		entry = entry.Str("path", path)
	}
	entry.Msg(message)
}
