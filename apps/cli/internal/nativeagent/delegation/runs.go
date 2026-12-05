package delegation

import (
	"context"
	"encoding/json"
	"time"

	"yishan/apps/cli/internal/nativeagent/session"
)

// Status is where a run stands.
type Status string

const (
	// StatusQueued is a run waiting for the scheduler. It is the daemon's own
	// state: the records only say a run started and how it ended.
	StatusQueued    Status = "queued"
	StatusRunning   Status = "running"
	StatusCompleted Status = "completed"
	StatusFailed    Status = "failed"
	StatusCancelled Status = "cancelled"
)

// Cause says why a run failed or was cancelled.
type Cause string

const (
	// CauseUser is the user stopping the run.
	CauseUser Cause = "user"
	// CauseParentClosed is the parent session closing.
	CauseParentClosed Cause = "parent_closed"
	// CauseParentAborted is the user aborting the parent's turn that waited
	// for a foreground run.
	CauseParentAborted Cause = "parent_aborted"
	// CauseTimeout is the run passing its time or turn limit.
	CauseTimeout Cause = "timeout"
	// CauseForced is a run that ignored cancellation and was dropped.
	CauseForced Cause = "forced"
	// CauseDaemonShutdown is the daemon stopping, or a run the daemon lost
	// without recording its end (a crash).
	CauseDaemonShutdown Cause = "daemon_shutdown"
)

// Run is one run as the parent's records tell it.
type Run struct {
	Start
	StartedAt  time.Time
	Status     Status
	Cause      Cause
	Summary    string
	Usage      *Usage
	FinishedAt time.Time
}

// Runs lists the runs recorded in the parent's transcript, in the order they
// started. running reports whether the daemon is running a run now; a run
// with no finish record that is not running was lost with a daemon that
// stopped without recording it, and reads as cancelled.
func Runs(ctx context.Context, parent entryLog, running func(runID string) bool) ([]Run, error) {
	entries, err := parent.Entries(ctx, RecordType)
	if err != nil {
		return nil, err
	}
	return replay(entries, running), nil
}

func replay(entries []session.Entry, running func(runID string) bool) []Run {
	var runs []Run
	index := map[string]int{}
	for _, entry := range entries {
		var stored record
		if json.Unmarshal(entry.Data, &stored) != nil || stored.RunID == "" {
			continue // not a record this version can read
		}
		at, seen := index[stored.RunID]
		switch {
		case stored.Event == eventStarted && !seen:
			index[stored.RunID] = len(runs)
			runs = append(runs, started(stored, entry.Timestamp))
		case stored.Event == eventFinished && seen && runs[at].Status == StatusRunning:
			runs[at].finish(stored, entry.Timestamp)
		}
	}
	for i := range runs {
		if runs[i].Status == StatusRunning && (running == nil || !running(runs[i].RunID)) {
			runs[i].Status, runs[i].Cause = StatusCancelled, CauseDaemonShutdown
		}
	}
	return runs
}

func started(stored record, at time.Time) Run {
	return Run{
		Start: Start{
			RunID: stored.RunID, ChildSessionID: stored.ChildSessionID, Role: stored.Role, Prompt: stored.Prompt,
			Background: stored.Background, ToolCallID: stored.ToolCallID, CWD: stored.CWD,
			WorkspaceID: stored.WorkspaceID, Placement: stored.Placement, Relation: stored.Relation,
		},
		StartedAt: at,
		Status:    StatusRunning,
	}
}

func (r *Run) finish(stored record, at time.Time) {
	r.Status, r.Cause, r.Summary, r.Usage, r.FinishedAt = stored.Status, stored.Cause, stored.Summary, stored.Usage, at
}
