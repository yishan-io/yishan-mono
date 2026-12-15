package app

import (
	"context"
	"os"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/runstate"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/memory/extract"
	"yishan/apps/cli/internal/nativeagent"
	nativeagentsvc "yishan/apps/cli/internal/nativeagent/service"
)

// newMemoryExtraction composes the memory extractor: it reads ys sessions,
// Claude sessions and task outcomes, asks the Yishan agent's models what to
// remember, and runs the daily curation. It is nil without the memory service
// or the agent.
func newMemoryExtraction(svc *services, agent *nativeagent.Agent, lc *lifecycle) *extract.Runner {
	if svc.Memory == nil || agent == nil {
		return nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		log.Warn().Err(err).Msg("memory extraction: no home directory; Claude sessions are not read")
	}
	runner := extract.NewRunner(extract.Deps{
		Memory: svc.Memory, Completer: agent, Marks: svc.Memory.Marks(), HomeDir: home, Curation: svc.Memory,
		Ys: func(sessionID, after string) ([]extract.Turn, string, error) {
			stored, last, err := agent.TranscriptSince(sessionID, after)
			turns := make([]extract.Turn, 0, len(stored))
			for _, turn := range stored {
				turns = append(turns, extract.Turn{ID: turn.EntryID, Role: turn.Role, Text: turn.Text})
			}
			return turns, last, err
		},
		Workspaces: func(_ context.Context, workspaceID string) (string, error) {
			ws, err := svc.Workspaces.GetWorkspace(workspaceID)
			return ws.ProjectID, err
		},
	})
	lc.OnStart("memory extraction", func() error { runner.Start(); return nil })
	lc.OnStop(runner.Stop)
	return runner
}

// afterRun tells memory extraction and points of a ys run's change.
func (s *services) afterRun(change nativeagentsvc.RunChange) {
	s.extractAfterRun(change)
	s.pointsAfterRun(change)
}

// extractAfterRun schedules a ys session once its run finished; the runner
// waits until the session has been quiet for a while. A subagent's session is
// not read: its parent's transcript holds what came of it.
func (s *services) extractAfterRun(change nativeagentsvc.RunChange) {
	if s.MemoryExtraction == nil || change.State != runstate.Finished || change.ParentSessionID != "" ||
		change.Scheduled {
		return
	}
	s.MemoryExtraction.Schedule(extract.Job{
		Source: extract.SourceYs, Key: change.SessionID, WorkspaceID: change.WorkspaceID,
	})
}

// extractOutcome reads a finished task's outcome at once.
func (s *services) extractOutcome(_ context.Context, task localtask.Task, outcome string) {
	if s.MemoryExtraction == nil {
		return
	}
	job := extract.Job{Source: extract.SourceTask, Key: task.ID, Title: task.Title, Text: outcome}
	if task.ProjectID != nil {
		job.ProjectID = *task.ProjectID
	}
	s.MemoryExtraction.Now(job)
}
