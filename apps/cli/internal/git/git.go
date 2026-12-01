package git

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"yishan/apps/cli/internal/apperror"
	gitexec "yishan/apps/cli/internal/git/exec"
)

// Service provides git operations for workspaces. Methods are grouped by file:
// changes.go (stage, revert, commit), branch.go (branches, commits, diffs),
// push.go (push, rename, fetch), pr.go (pull requests via gh), ignore.go
// (worktree readiness, ignore checks) and exec.go (gh and output parsing helpers).
type Service struct {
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

func New() *Service {
	return &Service{
		branchCache:            make(map[string]branchCacheEntry),
		branchPullRequestCache: make(map[string]branchPullRequestCacheEntry),
	}
}

// NewWithRunner injects command creation for worktree readiness,
// ignore checks, and head names (including CurrentBranch). Nil uses the shared runner.
func NewWithRunner(runner CommandRunner) *Service {
	s := New()
	s.runner = runner
	return s
}

func (s *Service) Inspect(ctx context.Context, path string) (InspectResult, error) {
	candidatePath := strings.TrimSpace(path)
	if candidatePath == "" {
		return InspectResult{}, apperror.New(apperror.InvalidParams, "path is required")
	}
	absPath, err := filepath.Abs(candidatePath)
	if err != nil {
		return InspectResult{}, err
	}
	statInfo, err := os.Stat(absPath)
	if err == nil && !statInfo.IsDir() {
		absPath = filepath.Dir(absPath)
	}
	topLevel, err := gitexec.Output(ctx, absPath, "rev-parse", "--show-toplevel")
	if err != nil || strings.TrimSpace(topLevel) == "" {
		return InspectResult{IsGitRepository: false}, nil
	}
	repoRoot, err := filepath.Abs(strings.TrimSpace(topLevel))
	if err != nil {
		return InspectResult{}, fmt.Errorf("resolve repository root: %w", err)
	}
	repoRoot, err = filepath.EvalSymlinks(repoRoot)
	if err != nil {
		return InspectResult{}, fmt.Errorf("canonicalize repository root: %w", err)
	}
	remoteURL, _ := gitexec.Output(ctx, repoRoot, "config", "--get", "remote.origin.url")
	currentBranch, _ := gitexec.Output(ctx, repoRoot, "rev-parse", "--abbrev-ref", "HEAD")
	return InspectResult{
		IsGitRepository: true,
		RepositoryRoot:  repoRoot,
		RemoteURL:       strings.TrimSpace(remoteURL),
		CurrentBranch:   strings.TrimSpace(currentBranch),
	}, nil
}
