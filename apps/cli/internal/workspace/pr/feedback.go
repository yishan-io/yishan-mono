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
	if focus == FeedbackChecks && strings.TrimSpace(reference) == "" && ws.PullRequest != nil {
		// The tracker read which checks failed; only their logs are left.
		feedback := trackedChecks(*ws.PullRequest)
		t.readJobLogs(ctx, ws, &feedback)
		return feedback, nil
	}
	nameWithOwner, number, err := t.feedbackTarget(ctx, ws, reference)
	if err != nil {
		return github.PullRequestFeedback{}, err
	}
	feedback, err := t.pullRequests.PullRequestFeedback(ctx, ws.Path, nameWithOwner, number)
	if err != nil || focus != FeedbackChecks {
		return feedback, err
	}
	t.readJobLogs(ctx, ws, &feedback)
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

// trackedChecks is the failure of a workspace's pull request as the tracker
// last read it.
func trackedChecks(pr workspace.PullRequest) github.PullRequestFeedback {
	return github.PullRequestFeedback{
		NameWithOwner: pr.NameWithOwner, Number: pr.Number, Title: pr.Title, URL: pr.URL,
		HeadRefName: pr.Branch, HeadSHA: pr.HeadSHA, ReviewThreads: []github.ReviewThread{},
		ChangeRequests: []github.ChangeRequest{}, FailedChecks: github.FailedChecksOf(pr.Checks),
	}
}
