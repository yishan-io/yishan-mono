package service

import (
	"context"
	"fmt"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/worktree"
)

// onWorkspace adapts Git methods that only need the workspace path.
// Resolve the Git service on invocation: contract generation only registers methods.
func onWorkspace[Req rpc.WorkspaceScoped, Res any](
	s *Service,
	fn func(*git.GitService, context.Context, string) (Res, error),
) func(context.Context, Req) (Res, error) {
	return onWorkspaceWith(s, func(ctx context.Context, root string, _ Req) (Res, error) {
		return fn(s.deps.Git, ctx, root)
	})
}

// onWorkspaceWith resolves the workspace path before calling an operation.
func onWorkspaceWith[Req rpc.WorkspaceScoped, Res any](
	s *Service,
	fn func(context.Context, string, Req) (Res, error),
) func(context.Context, Req) (Res, error) {
	return func(ctx context.Context, req Req) (Res, error) {
		ws, err := s.GetWorkspace(req.WorkspaceKey())
		if err != nil {
			var zero Res
			return zero, err
		}
		return fn(ctx, ws.Path, req)
	}
}

// registerGit registers the git.* methods against the Git and worktree operations.
func (s *Service) registerGit(router *rpc.Router) {
	s.registerGitReads(router)
	s.registerGitChanges(router)
	s.registerGitBranches(router)
}

func (s *Service) registerGitReads(router *rpc.Router) {
	rpc.Register(router, rpc.MethodGitStatus, onWorkspace[rpc.GitStatusParams](s, (*git.GitService).Status))
	rpc.Register(router, rpc.MethodGitInspect, onWorkspace[rpc.GitInspectParams](s, (*git.GitService).Inspect))
	rpc.Register(
		router,
		rpc.MethodGitInspectPath,
		func(ctx context.Context, req rpc.GitInspectPathParams) (git.GitInspectResult, error) {
			return s.deps.Git.Inspect(ctx, req.Path)
		},
	)
	rpc.Register(router, rpc.MethodGitListChanges, onWorkspace[rpc.GitStatusParams](s, (*git.GitService).ListChanges))
	rpc.Register(
		router,
		rpc.MethodGitBranchStatus,
		onWorkspace[rpc.GitStatusParams](s, (*git.GitService).BranchStatus),
	)
	rpc.Register(router, rpc.MethodGitBranches, onWorkspace[rpc.GitStatusParams](s, (*git.GitService).ListBranches))
	rpc.Register(router, rpc.MethodGitAuthorName, onWorkspace[rpc.GitStatusParams](s, (*git.GitService).AuthorName))
	rpc.Register(
		router,
		rpc.MethodGitBranchPullRequest,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, root string, req rpc.GitBranchPullRequestParams,
			) (git.GitBranchPullRequestStatus, error) {
				return s.deps.Git.BranchPullRequest(ctx, root, req.Branch)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitCommitsToTarget,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, root string, req rpc.GitTargetBranchParams,
			) (git.GitCommitComparison, error) {
				return s.deps.Git.ListCommitsToTarget(ctx, root, req.TargetBranch)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitBranchDiffSummary,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, root string, req rpc.GitTargetBranchParams,
			) (git.GitBranchDiffSummary, error) {
				return s.deps.Git.BranchDiffSummary(ctx, root, req.TargetBranch)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitCommitDiff,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitCommitDiffParams) (git.GitDiffContent, error) {
				return s.deps.Git.ReadCommitDiff(ctx, root, req.CommitHash, req.Path)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitBranchDiff,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitBranchDiffParams) (git.GitDiffContent, error) {
				return s.deps.Git.ReadBranchComparisonDiff(ctx, root, req.TargetBranch, req.Path)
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
			func(ctx context.Context, root string, req rpc.GitPathsParams) (rpc.GitTrackResult, error) {
				return rpc.GitTrackResult{Tracked: true}, s.deps.Git.TrackChanges(ctx, root, req.Paths)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitUnstage,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitPathsParams) (rpc.GitUnstageResult, error) {
				return rpc.GitUnstageResult{Unstaged: true}, s.deps.Git.UnstageChanges(ctx, root, req.Paths)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitRevert,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitPathsParams) (rpc.GitRevertResult, error) {
				return rpc.GitRevertResult{Reverted: true}, s.deps.Git.RevertChanges(ctx, root, req.Paths)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitCommit,
		onWorkspaceWith(s, func(ctx context.Context, root string, req rpc.GitCommitParams) (string, error) {
			return s.deps.Git.CommitChanges(ctx, root, req.Message, req.Amend, req.Signoff)
		}),
	)
	rpc.Register(router, rpc.MethodGitPush, onWorkspace[rpc.GitStatusParams](s, (*git.GitService).PushBranch))
	rpc.Register(router, rpc.MethodGitPublish, onWorkspace[rpc.GitStatusParams](s, (*git.GitService).PublishBranch))
}

func (s *Service) registerGitBranches(router *rpc.Router) {
	rpc.Register(router, rpc.MethodGitRenameBranch, s.RenameBranch)
	rpc.Register(
		router,
		rpc.MethodGitRemoveBranch,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitRemoveBranchParams) (rpc.GitRemovedResult, error) {
				return rpc.GitRemovedResult{Removed: true}, worktree.RemoveBranch(ctx, root, req.Branch, req.Force)
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitPrMerge,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitPrMergeParams) (rpc.GitOutputResult, error) {
				out, err := s.deps.Git.MergePullRequest(ctx, root, req.PrNumber, req.Method, req.DeleteBranch)
				return rpc.GitOutputResult{Output: out}, err
			},
		),
	)
	rpc.Register(
		router,
		rpc.MethodGitPrClose,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitPrCloseParams) (rpc.GitOutputResult, error) {
				out, err := s.deps.Git.ClosePullRequest(ctx, root, req.PrNumber)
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
				ctx context.Context, root string, req rpc.GitCreateWorktreeParams,
			) (rpc.GitWorktreeCreateResult, error) {
				err := worktree.CreateWorktree(ctx, root, req.Branch, req.WorktreePath, req.CreateBranch, req.FromRef)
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
				ctx context.Context, root string, req rpc.GitRemoveWorktreeParams,
			) (rpc.GitRemovedResult, error) {
				return rpc.GitRemovedResult{
					Removed: true,
				}, worktree.RemoveWorktree(
					ctx,
					root,
					req.WorktreePath,
					req.Force,
				)
			},
		),
	)
}

// RenameBranch renames the workspace's branch and records the new name on the
// stored row so the next list shows it.
func (s *Service) RenameBranch(ctx context.Context, req rpc.GitRenameBranchParams) (rpc.GitRenameBranchResult, error) {
	ws, err := s.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return rpc.GitRenameBranchResult{}, err
	}
	if err := s.deps.Git.RenameBranch(ctx, ws.Path, req.NextBranch); err != nil {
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
