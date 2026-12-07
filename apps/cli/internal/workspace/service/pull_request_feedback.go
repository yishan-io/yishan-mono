package service

import (
	"context"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/rpc"
	workspacepr "yishan/apps/cli/internal/workspace/pr"
)

// PullRequestFeedbackResult is what is open on a pull request, and the same
// as a prompt that asks an agent to act on it.
type PullRequestFeedbackResult struct {
	Feedback github.PullRequestFeedback `json:"feedback"`
	Prompt   string                     `json:"prompt"`
}

// ReadPullRequestFeedback reads a pull request's open feedback on an open
// workspace, for the person to hand to an agent or an agent to read itself:
// review comments to analyse ("reviews") or failed checks to fix ("checks").
func (s *Service) ReadPullRequestFeedback(
	ctx context.Context, req rpc.WorkspaceReadPullRequestFeedbackParams,
) (PullRequestFeedbackResult, error) {
	if req.WorkspaceID == "" || req.Reference == "" {
		return PullRequestFeedbackResult{}, rpc.NewError(
			rpc.CodeInvalidParams,
			"workspaceId and reference are required",
		)
	}
	focus := workspacepr.FeedbackFocus(req.Focus)
	prompt := workspacepr.ReviewPrompt
	switch focus {
	case workspacepr.FeedbackReviews:
	case workspacepr.FeedbackChecks:
		prompt = workspacepr.ChecksPrompt
	default:
		return PullRequestFeedbackResult{}, rpc.NewError(rpc.CodeInvalidParams, "focus must be reviews or checks")
	}
	if _, err := s.GetWorkspace(req.WorkspaceID); err != nil {
		return PullRequestFeedbackResult{}, err
	}
	feedback, err := s.deps.PRTracker.Feedback(ctx, req.WorkspaceID, req.Reference, focus)
	if err != nil {
		return PullRequestFeedbackResult{}, err
	}
	return PullRequestFeedbackResult{Feedback: feedback, Prompt: prompt(feedback)}, nil
}
