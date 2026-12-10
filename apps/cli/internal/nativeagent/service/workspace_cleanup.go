package service

import (
	"context"
	"sync"
)

// BeginWorkspaceCleanup stops the workspace's sessions and refuses new ones
// there until FinishWorkspaceCleanup, so nothing runs in a worktree that is
// being removed. Stopping is not undone if the cleanup fails: the workspace
// is already closed, and the daemon retries the cleanup.
func (s *Service) BeginWorkspaceCleanup(_ context.Context, workspaceID string) error {
	s.mu.Lock()
	s.closing[workspaceID]++
	parents := map[string]*openSession{}
	for id, open := range s.sessions {
		if open.workspaceID == workspaceID && open.child == nil {
			parents[id] = open
		}
	}
	s.mu.Unlock()
	s.stopRuns(parents) // their children stop and drop out with their runs
	var stopping []*openSession
	s.mu.Lock()
	for id, open := range parents {
		if s.sessions[id] == open {
			stopping = append(stopping, open)
			delete(s.sessions, id)
		}
	}
	s.mu.Unlock()
	var wg sync.WaitGroup
	for _, open := range stopping {
		wg.Go(func() {
			open.runtime().stop()
			open.close("stopped")
		})
	}
	wg.Wait()
	return nil
}

// FinishWorkspaceCleanup ends one BeginWorkspaceCleanup, whether the
// cleanup committed or aborted.
func (s *Service) FinishWorkspaceCleanup(workspaceID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closing[workspaceID] <= 1 {
		delete(s.closing, workspaceID)
		return
	}
	s.closing[workspaceID]--
}

func (s *Service) isClosing(workspaceID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.closing[workspaceID] > 0
}
