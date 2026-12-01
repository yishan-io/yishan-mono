package git

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"yishan/apps/cli/internal/apperror"
)

// GitService provides git operations for workspaces.
// Methods are grouped into focused files:
//   - git_changes.go  — ListChanges, TrackChanges, UnstageChanges, RevertChanges, CommitChanges
//   - git_branch.go   — BranchStatus, ListBranches, CurrentBranch, AuthorName, MainWorktreePath,
//     ListCommitsToTarget, BranchDiffSummary, ReadCommitDiff, ReadBranchComparisonDiff
//   - git_push.go     — PushBranch, PublishBranch, RenameBranch, RemoveBranch, FetchRefShallow,
//     FetchRef, resolveRemote
//   - git_pr.go       — BranchPullRequest, BranchPullRequestWithDetails, branchPullRequest,
//     getPullRequestChecks, getPullRequestDeployments, getDeploymentStatus
//   - git_worktree.go — CreateWorktree, RemoveWorktree
//   - git_exec.go     — gitCommand, gitCommandCombined, ghCommand, ghJSON, parseNumstat,
//     parseStatusOutput, helper functions
type GitService struct {
	runner                 CommandRunner
	mu                     sync.RWMutex
	branchCache            map[string]branchCacheEntry
	branchPullRequestCache map[string]branchPullRequestCacheEntry

	// ghOnce lazily resolves the gh CLI path and environment once per GitService
	// lifetime. Subsequent calls return the cached values without re-spawning a
	// login shell subprocess.
	ghOnce sync.Once
	ghPath string
	ghEnv  []string
}

func NewGitService() *GitService {
	return &GitService{
		branchCache:            make(map[string]branchCacheEntry),
		branchPullRequestCache: make(map[string]branchPullRequestCacheEntry),
	}
}

// NewGitServiceWithRunner injects command creation for worktree readiness,
// ignore checks, and head names (including CurrentBranch). Nil uses the shared runner.
func NewGitServiceWithRunner(runner CommandRunner) *GitService {
	s := NewGitService()
	s.runner = runner
	return s
}

func (s *GitService) Status(ctx context.Context, root string) (GitStatusResponse, error) {
	out, err := gitCommand(ctx, root, "status", "--porcelain", "--branch")
	if err != nil {
		return GitStatusResponse{}, err
	}
	return parseStatusOutput(out), nil
}

func (s *GitService) Inspect(ctx context.Context, path string) (GitInspectResult, error) {
	candidatePath := strings.TrimSpace(path)
	if candidatePath == "" {
		return GitInspectResult{}, apperror.New(apperror.InvalidParams, "path is required")
	}
	absPath, err := filepath.Abs(candidatePath)
	if err != nil {
		return GitInspectResult{}, err
	}
	statInfo, err := os.Stat(absPath)
	if err == nil && !statInfo.IsDir() {
		absPath = filepath.Dir(absPath)
	}
	topLevel, err := gitCommand(ctx, absPath, "rev-parse", "--show-toplevel")
	if err != nil || strings.TrimSpace(topLevel) == "" {
		return GitInspectResult{IsGitRepository: false}, nil
	}
	repoRoot, err := filepath.Abs(strings.TrimSpace(topLevel))
	if err != nil {
		return GitInspectResult{}, fmt.Errorf("resolve repository root: %w", err)
	}
	repoRoot, err = filepath.EvalSymlinks(repoRoot)
	if err != nil {
		return GitInspectResult{}, fmt.Errorf("canonicalize repository root: %w", err)
	}
	remoteURL, _ := gitCommand(ctx, repoRoot, "config", "--get", "remote.origin.url")
	currentBranch, _ := gitCommand(ctx, repoRoot, "rev-parse", "--abbrev-ref", "HEAD")
	return GitInspectResult{
		IsGitRepository: true,
		RepositoryRoot:  repoRoot,
		RemoteURL:       strings.TrimSpace(remoteURL),
		CurrentBranch:   strings.TrimSpace(currentBranch),
	}, nil
}
