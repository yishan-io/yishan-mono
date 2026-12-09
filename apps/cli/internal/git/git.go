package git

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/apperror"
	gitexec "yishan/apps/cli/internal/git/exec"
)

// Client runs git commands and parses their output. It holds no caches;
// callers own caching policy. Methods are grouped by file: changes.go (stage,
// revert, commit), branch.go (branches, commits, diffs), push.go (push, rename,
// fetch), ignore.go (worktree readiness, ignore checks), and layout.go (Git
// directory layout). Pull requests live in internal/github.
type Client struct {
	runner CommandRunner
}

// NewClient builds a client that uses the shared git runner.
func NewClient() *Client {
	return &Client{}
}

// NewClientWithRunner injects command creation for worktree readiness,
// ignore checks, and head names (including CurrentBranch). Nil uses the shared runner.
func NewClientWithRunner(runner CommandRunner) *Client {
	return &Client{runner: runner}
}

func (c *Client) Inspect(ctx context.Context, path string) (InspectResult, error) {
	if path == "" {
		return InspectResult{}, apperror.New(apperror.InvalidParams, "path is required")
	}
	absPath, err := filepath.Abs(path)
	if err != nil {
		return InspectResult{}, err
	}
	statInfo, err := os.Stat(absPath)
	if err == nil && !statInfo.IsDir() {
		absPath = filepath.Dir(absPath)
	}
	topLevel, err := gitexec.Output(ctx, absPath, "rev-parse", "--show-toplevel")
	topLevel = strings.TrimSpace(topLevel)
	if err != nil || topLevel == "" {
		return InspectResult{IsGitRepository: false}, nil
	}
	repoRoot, err := filepath.Abs(topLevel)
	if err != nil {
		return InspectResult{}, fmt.Errorf("resolve repository root: %w", err)
	}
	repoRoot, err = filepath.EvalSymlinks(repoRoot)
	if err != nil {
		return InspectResult{}, fmt.Errorf("canonicalize repository root: %w", err)
	}
	remoteURL, _ := gitexec.Output(ctx, repoRoot, "config", "--get", "remote.origin.url")
	currentBranch, _ := gitexec.Output(ctx, repoRoot, "rev-parse", "--abbrev-ref", "HEAD")
	_, headErr := gitexec.Output(ctx, repoRoot, "rev-parse", "--verify", "--quiet", "HEAD")
	return InspectResult{
		IsGitRepository: true,
		RepositoryRoot:  repoRoot,
		RemoteURL:       strings.TrimSpace(remoteURL),
		CurrentBranch:   strings.TrimSpace(currentBranch),
		HasCommits:      headErr == nil,
	}, nil
}
