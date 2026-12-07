package pr

import (
	"context"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// maxAutoFixes is how many times in a row the failed checks of an agent's
// pull request go to that agent without the user: once, then the user decides,
// so a fix that keeps failing cannot loop.
const maxAutoFixes = 1

// AutoFix is a failure of an agent's pull request handed to that agent.
type AutoFix struct {
	Workspace   workspace.Workspace
	PullRequest workspace.PullRequest
	Prompt      string
}

// AutoFixOutcome is what became of an automatic fix: submitted to the agent,
// queued until the agent's turn ends, pasted into its terminal for the user to
// send (they typed there lately), no agent reached, or given up because the
// previous fix failed too.
type AutoFixOutcome string

const (
	AutoFixSubmitted AutoFixOutcome = "submitted"
	AutoFixQueued    AutoFixOutcome = "queued"
	AutoFixPasted    AutoFixOutcome = "pasted"
	AutoFixNoAgent   AutoFixOutcome = "no-agent"
	AutoFixGaveUp    AutoFixOutcome = "gave-up"
)

// AutoFixEvent reports an automatic fix of a workspace's pull request.
type AutoFixEvent struct {
	WorkspaceID string
	PullRequest workspace.PullRequest
	Outcome     AutoFixOutcome
}

// autoFixState is the run of failures of a workspace's pull request: the
// head commit whose failure was last handled (or found when the daemon first
// read the pull request) and the fixes handed out since the checks last
// passed.
type autoFixState struct {
	key        prKey
	handledSHA string
	attempts   int
}

type autoFixAction int

const (
	autoFixNone autoFixAction = iota
	autoFixSend
	autoFixGiveUp
)

// considerAutoFix hands the failed checks of an agent's pull request to that
// agent when the checks of a head commit settled with a GitHub Actions job
// failed; at most maxAutoFixes times in a row. A failure already there when
// the daemon first reads the pull request (after a restart) is left to the
// user.
func (t *Tracker) considerAutoFix(ws workspace.Workspace, pr *workspace.PullRequest) {
	t.mu.Lock()
	deps := t.autoFixDeps
	if deps.Deliver == nil || pr == nil || pr.Source != workspace.PullRequestSourceAgent {
		delete(t.autoFixes, ws.ID)
		t.mu.Unlock()
		return
	}
	action := t.autoFixActionLocked(ws.ID, pr)
	t.mu.Unlock()
	if action == autoFixNone || !t.autoFixWanted(deps) {
		if action == autoFixSend {
			t.mu.Lock()
			t.autoFixes[ws.ID].attempts--
			t.mu.Unlock()
		}
		return
	}
	if action == autoFixGiveUp {
		publishAutoFix(deps, ws.ID, *pr, AutoFixGaveUp)
		return
	}
	snapshot := *pr
	t.jobs.Add(1)
	go func() {
		defer t.jobs.Done()
		t.sendAutoFix(deps, ws, snapshot)
	}()
}

// autoFixActionLocked decides what a read of an agent's pull request calls
// for. t.mu must be held.
func (t *Tracker) autoFixActionLocked(workspaceID string, pr *workspace.PullRequest) autoFixAction {
	key := keyOf(pr.NameWithOwner, pr.Number)
	failed := github.FailedChecksOf(pr.Checks)
	settledFailure := len(pr.Checks) > 0 && !hasPendingChecks(pr) && len(failed) > 0
	state := t.autoFixes[workspaceID]
	if state == nil || state.key != key {
		state = &autoFixState{key: key}
		t.autoFixes[workspaceID] = state
		if settledFailure {
			state.handledSHA = pr.HeadSHA
		}
		return autoFixNone
	}
	switch {
	case pr.Complete || strings.EqualFold(pr.GitHubState, "CLOSED"):
		return autoFixNone
	case len(pr.Checks) > 0 && !hasPendingChecks(pr) && len(failed) == 0:
		state.attempts = 0
		return autoFixNone
	case !settledFailure || state.handledSHA == pr.HeadSHA || len(firstJobs(failed)) == 0:
		return autoFixNone
	}
	state.handledSHA = pr.HeadSHA
	if state.attempts >= maxAutoFixes {
		return autoFixGiveUp
	}
	state.attempts++
	return autoFixSend
}

// sendAutoFix reads the failed jobs' logs and hands the failure to the agent.
func (t *Tracker) sendAutoFix(deps AutoFixDeps, ws workspace.Workspace, pr workspace.PullRequest) {
	ctx, cancel := t.jobContext()
	defer cancel()
	feedback := trackedChecks(pr)
	t.readJobLogs(ctx, ws, &feedback)
	outcome, err := deps.Deliver(ctx, AutoFix{Workspace: ws, PullRequest: pr, Prompt: AutoFixPrompt(feedback)})
	if err != nil {
		log.Warn().Err(err).Str("workspaceId", ws.ID).Int("pullRequest", pr.Number).
			Msg("failed to hand failed checks to the agent")
		outcome = AutoFixNoAgent
	}
	publishAutoFix(deps, ws.ID, pr, outcome)
}

// autoFixWanted reads whether the user wants automatic fixes.
func (t *Tracker) autoFixWanted(deps AutoFixDeps) bool {
	if deps.Enabled == nil {
		return true
	}
	ctx, cancel := t.jobContext()
	defer cancel()
	return deps.Enabled(ctx)
}

func publishAutoFix(deps AutoFixDeps, workspaceID string, pr workspace.PullRequest, outcome AutoFixOutcome) {
	if deps.OnAutoFix != nil {
		deps.OnAutoFix(AutoFixEvent{WorkspaceID: workspaceID, PullRequest: pr, Outcome: outcome})
	}
}

// AutoFixDeps turn automatic fixing on: Deliver hands a failure to the
// agent; Enabled says whether the user wants it (nil: yes); OnAutoFix reports
// each fix and each one given up.
type AutoFixDeps struct {
	Deliver   func(context.Context, AutoFix) (AutoFixOutcome, error)
	Enabled   func(context.Context) bool
	OnAutoFix func(AutoFixEvent)
}

// SetAutoFix turns automatic fixing on; the agents it reaches are built after
// the tracker.
func (t *Tracker) SetAutoFix(deps AutoFixDeps) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.autoFixDeps = deps
}
