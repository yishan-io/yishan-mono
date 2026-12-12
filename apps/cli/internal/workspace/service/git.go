package service

import (
	"context"
	"fmt"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// onWorkspace adapts Git methods that only need the workspace path.
// Resolve the Git service on invocation: contract generation only registers methods.
func onWorkspace[Req rpc.WorkspaceScoped, Res any](
	s *Service,
	fn func(*git.Client, context.Context, string) (Res, error),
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
	rpc.Register(router, rpc.MethodGitInspect, onWorkspace[rpc.GitInspectParams](s, (*git.Client).Inspect))
	rpc.Register(
		router,
		rpc.MethodGitInspectPath,
		func(ctx context.Context, req rpc.GitInspectPathParams) (git.InspectResult, error) {
			return s.deps.Git.Inspect(ctx, req.Path)
		},
	)
	rpc.Register(
		router,
		rpc.MethodGitListChanges,
		onWorkspace[rpc.GitStatusParams](s, (*git.Client).ListChanges),
		rpc.AllowRemote,
	)
	rpc.Register(
		router,
		rpc.MethodGitBranchStatus,
		onWorkspace[rpc.GitStatusParams](s, (*git.Client).BranchStatus),
		rpc.AllowRemote,
	)
	rpc.Register(router, rpc.MethodGitBranches, onWorkspaceWith(
		s, func(ctx context.Context, root string, _ rpc.GitStatusParams) (git.BranchList, error) {
			return s.ListBranches(ctx, root)
		},
	), rpc.AllowRemote)
	rpc.Register(router, rpc.MethodGitAuthorName, onWorkspace[rpc.GitStatusParams](s, (*git.Client).AuthorName))
	rpc.Register(
		router,
		rpc.MethodGitCommitsToTarget,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, root string, req rpc.GitTargetBranchParams,
			) (git.CommitComparison, error) {
				return s.deps.Git.ListCommitsToTarget(ctx, root, req.TargetBranch)
			},
		),
		rpc.AllowRemote,
	)
	rpc.Register(
		router,
		rpc.MethodGitBranchDiffSummary,
		onWorkspaceWith(
			s,
			func(
				ctx context.Context, root string, req rpc.GitTargetBranchParams,
			) (git.BranchDiffSummary, error) {
				return s.deps.Git.BranchDiffSummary(ctx, root, req.TargetBranch)
			},
		),
		rpc.AllowRemote,
	)
	rpc.Register(
		router,
		rpc.MethodGitCommitDiff,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitCommitDiffParams) (git.DiffContent, error) {
				return s.deps.Git.ReadCommitDiff(ctx, root, req.CommitHash, req.Path)
			},
		),
		rpc.AllowRemote,
	)
	rpc.Register(
		router,
		rpc.MethodGitBranchDiff,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitBranchDiffParams) (git.DiffContent, error) {
				return s.deps.Git.ReadBranchComparisonDiff(ctx, root, req.TargetBranch, req.Path)
			},
		),
		rpc.AllowRemote,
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
	rpc.Register(router, rpc.MethodGitPush, onWorkspace[rpc.GitStatusParams](s, (*git.Client).PushBranch))
	rpc.Register(router, rpc.MethodGitPublish, onWorkspace[rpc.GitStatusParams](s, (*git.Client).PublishBranch))
}

func (s *Service) registerGitBranches(router *rpc.Router) {
	rpc.Register(router, rpc.MethodGitRenameBranch, s.RenameBranch)
	rpc.Register(
		router,
		rpc.MethodGitPrMerge,
		onWorkspaceWith(
			s,
			func(ctx context.Context, root string, req rpc.GitPrMergeParams) (rpc.GitOutputResult, error) {
				out, err := s.deps.GitHub.MergePullRequest(ctx, root, req.PrNumber, req.Method, req.DeleteBranch)
				if err == nil {
					s.fetchAfterMerge(ctx, root)
				}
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
				out, err := s.deps.GitHub.ClosePullRequest(ctx, root, req.PrNumber)
				return rpc.GitOutputResult{Output: out}, err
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
	if s.deps.WorkspaceStore != nil {
		if err := s.deps.WorkspaceStore.Update(
			ctx,
			req.WorkspaceID,
			workspace.RecordUpdate{Branch: &req.NextBranch},
		); err != nil {
			return rpc.GitRenameBranchResult{}, fmt.Errorf("record renamed branch: %w", err)
		}
	}
	return rpc.GitRenameBranchResult{Renamed: true}, nil
}

// fetchAfterMerge brings the merge into the remote-tracking branches, so the
// branch's changes against its base drop to what the merge did not take.
func (s *Service) fetchAfterMerge(ctx context.Context, root string) {
	if err := s.deps.Git.FetchRef(ctx, root, ""); err != nil {
		log.Warn().Err(err).Str("root", root).Msg("fetch after merging a pull request failed")
	}
}
