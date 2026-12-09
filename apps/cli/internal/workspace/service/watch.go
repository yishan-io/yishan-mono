package service

import (
	"yishan/apps/cli/internal/workspace"
)

// WatchAndTrack registers the filesystem watcher for a workspace and starts
// PR tracking for its worktree path. A non-git workspace is watched but has no
// pull requests to track.
func (s *Service) WatchAndTrack(ws workspace.Workspace) error {
	var watchErr error
	if s.deps.Watchers != nil {
		watchErr = s.deps.Watchers.Watch(ws.ID, ws.Path)
	}
	if s.deps.PRTracker != nil && !ws.NonGit {
		s.deps.PRTracker.EnsureTracked(ws.Path, true)
	}
	return watchErr
}

// WatchActiveWorkspaces registers filesystem watchers for every active
// workspace restored at daemon boot. HydrateFromDB restores workspaces into
// the manager but never registers watchers, so without this step no watcher
// would exist for them after a daemon restart and file-change events (which
// drive the Git Changes tab) would stop flowing.
func (s *Service) WatchActive() {
	for _, ws := range s.deps.Registry.List() {
		if ws.State != workspace.StateActive {
			continue
		}
		if ws.Path == "" {
			continue
		}
		_ = s.WatchAndTrack(ws) // startup watchers are best-effort
	}
}

func (s *Service) unwatch(path string) {
	if s.deps.Watchers != nil {
		s.deps.Watchers.Unwatch(path)
	}
}

func (s *Service) stopTracking(workspaceID string) {
	if s.deps.PRTracker != nil {
		s.deps.PRTracker.StopTracking(workspaceID)
	}
}
