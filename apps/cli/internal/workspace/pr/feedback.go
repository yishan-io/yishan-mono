package pr

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// FeedbackFocus is what of a pull request's open feedback is read.
type FeedbackFocus string

const (
	// FeedbackReviews is the unresolved review threads and requested changes.
	FeedbackReviews FeedbackFocus = "reviews"
	// FeedbackChecks is the failed checks, with the end of each job's log.
	FeedbackChecks FeedbackFocus = "checks"
)

// maxJobLogs bounds how many failed jobs' logs one read fetches.
const maxJobLogs = 5

// Feedback reads what is open on a pull request for its author, for an agent
// to act on. Reference is a pull request URL, "owner/name#123", a number in
// the workspace's repository, or empty for the workspace's pull request.
// Reading the failed checks also reads the end of each failed job's log.
func (t *Tracker) Feedback(
	ctx context.Context, workspaceID string, reference string, focus FeedbackFocus,
) (github.PullRequestFeedback, error) {
	ws, ok := t.instances.Get(workspaceID)
	if !ok {
		return github.PullRequestFeedback{}, apperror.New(apperror.NotFound, "workspace not found")
	}
	nameWithOwner, number, err := t.feedbackTarget(ctx, ws, reference)
	if err != nil {
		return github.PullRequestFeedback{}, err
	}
	feedback, err := t.pullRequests.PullRequestFeedback(ctx, ws.Path, nameWithOwner, number)
	if err != nil || focus != FeedbackChecks {
		return feedback, err
	}
	t.readJobLogs(ctx, ws.Path, &feedback)
	return feedback, nil
}

// feedbackTarget is the pull request a reference names, or the workspace's
// own without one.
func (t *Tracker) feedbackTarget(ctx context.Context, ws workspace.Workspace, reference string) (string, int, error) {
	if strings.TrimSpace(reference) != "" {
		return t.resolveReference(ctx, ws.Path, reference)
	}
	if ws.PullRequest == nil {
		return "", 0, apperror.New(apperror.NotFound, "the workspace has no pull request")
	}
	return ws.PullRequest.NameWithOwner, ws.PullRequest.Number, nil
}

// readJobLogs fills in the logs of the failed jobs, the first maxJobLogs; a
// log that cannot be read keeps why.
func (t *Tracker) readJobLogs(ctx context.Context, root string, feedback *github.PullRequestFeedback) {
	read := 0
	for index := range feedback.FailedChecks {
		check := &feedback.FailedChecks[index]
		if check.JobID == 0 || read == maxJobLogs {
			continue
		}
		read++
		log, err := t.pullRequests.JobLog(ctx, root, feedback.NameWithOwner, check.JobID)
		if err != nil {
			check.LogError = err.Error()
			continue
		}
		check.Log = log
	}
}
