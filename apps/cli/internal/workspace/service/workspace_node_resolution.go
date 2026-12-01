package service

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	gitexec "yishan/apps/cli/internal/git/exec"
	"yishan/apps/cli/internal/platform/config"
)

func ensureSharedRepoClone(ctx context.Context, repoKey string, repoURL string) (string, error) {
	normalizedKey := strings.TrimSpace(repoKey)
	if normalizedKey == "" {
		return "", fmt.Errorf("repoKey is required to clone the project repository")
	}
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}
	repoPath := filepath.Join(yishanHome, "repos", normalizedKey)
	if err := os.MkdirAll(filepath.Dir(repoPath), 0o755); err != nil {
		return "", fmt.Errorf("create shared repo directory: %w", err)
	}
	gitRunner := gitexec.DefaultRunner()
	if _, err := os.Stat(repoPath); err == nil {
		fetchCmd, ok := gitRunner.CommandContext(ctx, "-C", repoPath, "fetch", "--all", "--prune")
		if !ok {
			return "", fmt.Errorf("git executable not found")
		}
		if out, fetchErr := fetchCmd.CombinedOutput(); fetchErr != nil {
			return "", fmt.Errorf("update shared repo clone (%s): %w", strings.TrimSpace(string(out)), fetchErr)
		}
		return repoPath, nil
	}
	cloneCmd, ok := gitRunner.CommandContext(ctx, "clone", "--bare", repoURL, repoPath)
	if !ok {
		return "", fmt.Errorf("git executable not found")
	}
	if out, cloneErr := cloneCmd.CombinedOutput(); cloneErr != nil {
		return "", fmt.Errorf("clone shared repo (%s): %w", strings.TrimSpace(string(out)), cloneErr)
	}
	return repoPath, nil
}
