package workspace

import (
	"context"
	"fmt"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
)

// onWorkspace adapts a workspace handle method that takes no arguments to a
// table method: it resolves the handle of the workspace the params name.
func onWorkspace[Req rpc.WorkspaceScoped, Res any](
	s *Service,
	fn func(instance.Handle, context.Context) (Res, error),
) func(context.Context, Req) (Res, error) {
	return onWorkspaceWith(s, func(ctx context.Context, handle instance.Handle, _ Req) (Res, error) {
		return fn(handle, ctx)
	})
}

// onWorkspaceWith is onWorkspace for methods that read the request.
func onWorkspaceWith[Req rpc.WorkspaceScoped, Res any](
	s *Service,
	fn func(context.Context, instance.Handle, Req) (Res, error),
) func(context.Context, Req) (Res, error) {
	return func(ctx context.Context, req Req) (Res, error) {
		handle, err := s.HandleFor(req.WorkspaceKey())
		if err != nil {
			var zero Res
			return zero, err
		}
		return fn(ctx, handle, req)
	}
}

// RegisterGit registers the git.* methods. Every method but git.renameBranch
// forwards to the workspace handle or the git service; renameBranch also
// records the branch on the stored row, so it stays a Service method.
func (s *Service) RegisterGit(router *rpc.Router) {
	s.registerGitReads(router)
	s.registerGitChanges(router)
	s.registerGitBranches(router)
}

func (s *Service) registerGitReads(router *rpc.Router) {
	rpc.Register(router, rpc.MethodGitStatus, onWorkspace[rpc.GitStatusParams](s, instance.Handle.GitStatus))
	rpc.Register(router, rpc.MethodGitInspect, onWorkspace[rpc.GitInspectParams](s, instance.Handle.GitInspect))
	rpc.Register(
		router,
		rpc.MethodGitInspectPath,
		func(ctx context.Context, req rpc.GitInspectPathParams) (git.GitInspectResult, error) {
			return s.deps.Git.Inspect(ctx, req.Path)
		},
	)
	rpc.Register(router, rpc.MethodGitListChanges, onWorkspace[rpc.GitStatusParams](s, instance.Handle.GitListChanges))
	rpc.Register(
		router,
		rpc.MethodGitBranchStatus,
		onWorkspace[rpc.GitStatusParams](s, instance.Handle.GitBranchStatus),
	)
	rpc.Register(router, rpc.MethodGitBranches, onWorkspace[rpc.GitStatusParams](s, instance.Handle.GitListBranches))
	rpc.Register(router, rpc.MethodGitAuthorName, onWorkspace[rpc.GitStatusParams](s, instance.Handle.GitAuthorName))
	rpc.Register(
		router,
		rpc.MethodGitBranchPullRequest,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, h instance.Handle, req rpc.GitBranchPullRequestParams,
			) (git.GitBranchPullRequestStatus, error) {
				return h.GitBranchPullRequest(ctx, req.Branch)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitCommitsToTarget,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, h instance.Handle, req rpc.GitTargetBranchParams,
			) (git.GitCommitComparison, error) {
				return h.GitListCommitsToTarget(ctx, req.TargetBranch)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitBranchDiffSummary,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, h instance.Handle, req rpc.GitTargetBranchParams,
			) (git.GitBranchDiffSummary, error) {
				return h.GitBranchDiffSummary(ctx, req.TargetBranch)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitCommitDiff,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitCommitDiffParams) (git.GitDiffContent, error) {
				return h.GitReadCommitDiff(ctx, req.CommitHash, req.Path)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitBranchDiff,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitBranchDiffParams) (git.GitDiffContent, error) {
				return h.GitReadBranchComparisonDiff(ctx, req.TargetBranch, req.Path)
			},
		),
	)
}

func (s *Service) registerGitChanges(router *rpc.Router) {
	rpc.Register(
		router,
		rpc.MethodGitTrack,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitPathsParams) (rpc.GitTrackResult, error) {
				return rpc.GitTrackResult{Tracked: true}, h.GitTrackChanges(ctx, req.Paths)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitUnstage,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitPathsParams) (rpc.GitUnstageResult, error) {
				return rpc.GitUnstageResult{Unstaged: true}, h.GitUnstageChanges(ctx, req.Paths)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitRevert,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitPathsParams) (rpc.GitRevertResult, error) {
				return rpc.GitRevertResult{Reverted: true}, h.GitRevertChanges(ctx, req.Paths)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitCommit,
		onWorkspaceWith(s, func(ctx context.Context, h instance.Handle, req rpc.GitCommitParams) (string, error) {
			return h.GitCommitChanges(ctx, req.Message, req.Amend, req.Signoff)
		}),
	)
	rpc.Register(router, rpc.MethodGitPush, onWorkspace[rpc.GitStatusParams](s, instance.Handle.GitPushBranch))
	rpc.Register(router, rpc.MethodGitPublish, onWorkspace[rpc.GitStatusParams](s, instance.Handle.GitPublishBranch))
}

func (s *Service) registerGitBranches(router *rpc.Router) {
	rpc.Register(router, rpc.MethodGitRenameBranch, s.RenameBranch)
	rpc.Register(
		router,
		rpc.MethodGitRemoveBranch,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitRemoveBranchParams) (rpc.GitRemovedResult, error) {
				return rpc.GitRemovedResult{Removed: true}, h.GitRemoveBranch(ctx, req.Branch, req.Force)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitPrMerge,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitPrMergeParams) (rpc.GitOutputResult, error) {
				out, err := h.GitPrMerge(ctx, req.PrNumber, req.Method, req.DeleteBranch)
				return rpc.GitOutputResult{Output: out}, err
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitPrClose,
		onWorkspaceWith(
			s,
			func(ctx context.Context, h instance.Handle, req rpc.GitPrCloseParams) (rpc.GitOutputResult, error) {
				out, err := h.GitPrClose(ctx, req.PrNumber)
				return rpc.GitOutputResult{Output: out}, err
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitWorktreeCreate,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, h instance.Handle, req rpc.GitCreateWorktreeParams,
			) (rpc.GitWorktreeCreateResult, error) {
				err := h.GitCreateWorktree(ctx, req.Branch, req.WorktreePath, req.CreateBranch, req.FromRef)
				return rpc.GitWorktreeCreateResult{Created: true}, err
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitWorktreeRemove,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, h instance.Handle, req rpc.GitRemoveWorktreeParams,
			) (rpc.GitRemovedResult, error) {
				return rpc.GitRemovedResult{Removed: true}, h.GitRemoveWorktree(ctx, req.WorktreePath, req.Force)
			},
		),
	)
}

// RenameBranch renames the workspace's branch and records the new name on the
// stored row so the next list shows it.
func (s *Service) RenameBranch(ctx context.Context, req rpc.GitRenameBranchParams) (rpc.GitRenameBranchResult, error) {
	handle, err := s.HandleFor(req.WorkspaceID)
	if err != nil {
		return rpc.GitRenameBranchResult{}, err
	}
	if err := handle.GitRenameBranch(ctx, req.NextBranch); err != nil {
		return rpc.GitRenameBranchResult{}, err
	}
	if s.deps.Store != nil {
		if err := s.deps.Store.Update(
			ctx,
			req.WorkspaceID,
			workspace.StoredWorkspaceUpdate{Branch: &req.NextBranch},
		); err != nil {
			return rpc.GitRenameBranchResult{}, fmt.Errorf("record renamed branch: %w", err)
		}
	}
	return rpc.GitRenameBranchResult{Renamed: true}, nil
}
