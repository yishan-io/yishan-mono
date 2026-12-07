package pr

import (
	"context"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/github"
)

// Feedback reads what is open on a pull request for its author, for an agent
// to act on: its unresolved review threads and requested changes. Reference
// is a pull request URL, "owner/name#123", or a number in the workspace's
// repository.
func (t *Tracker) Feedback(
	ctx context.Context, workspaceID string, reference string,
) (github.PullRequestFeedback, error) {
	ws, ok := t.instances.Get(workspaceID)
	if !ok {
		return github.PullRequestFeedback{}, apperror.New(apperror.NotFound, "workspace not found")
	}
	nameWithOwner, number, err := t.resolveReference(ctx, ws.Path, reference)
	if err != nil {
		return github.PullRequestFeedback{}, err
	}
	return t.pullRequests.PullRequestFeedback(ctx, ws.Path, nameWithOwner, number)
}
