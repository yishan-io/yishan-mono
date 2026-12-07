package service

import (
	"context"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/rpc"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
)

// PullRequestFeedbackFocusReviews reads unresolved review threads and
// requested changes.
const PullRequestFeedbackFocusReviews = "reviews"

// PullRequestFeedbackResult is what is open on a pull request, and the same
// as a prompt that asks an agent to act on it.
type PullRequestFeedbackResult struct {
	Feedback github.PullRequestFeedback `json:"feedback"`
	Prompt   string                     `json:"prompt"`
}

// ReadPullRequestFeedback reads a pull request's open feedback on an open
// workspace, for the person to hand to an agent or an agent to read itself.
func (s *Service) ReadPullRequestFeedback(
	ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams,
) (PullRequestFeedbackResult, error) {
	if req.WorkspaceID == "" || req.Reference == "" {
		return PullRequestFeedbackResult{}, rpc.NewError(
			rpc.CodeInvalidParams,
			"workspaceId and reference are required",
		)
	}
	if req.Focus != PullRequestFeedbackFocusReviews {
		return PullRequestFeedbackResult{}, rpc.NewError(rpc.CodeInvalidParams, "focus must be reviews")
	}
	if _, err := s.GetWorkspace(req.WorkspaceID); err != nil {
		return PullRequestFeedbackResult{}, err
	}
	feedback, err := s.deps.PRTracker.Feedback(ctx, req.WorkspaceID, req.Reference)
	if err != nil {
		return PullRequestFeedbackResult{}, err
	}
	return PullRequestFeedbackResult{Feedback: feedback, Prompt: workspacepr.ReviewPrompt(feedback)}, nil
}
