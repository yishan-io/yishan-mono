package git

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestClient_BranchDiffSummaryLeavesOutSquashMergedChanges(t *testing.T) {
	remote := filepath.Join(t.TempDir(), "remote.git")
	runGit(t, t.TempDir(), "init", "--bare", remote)
	repo := filepath.Join(t.TempDir(), "repo")
	runGit(t, t.TempDir(), "clone", remote, repo)
	runGit(t, repo, "config", "user.name", "Test User")
	runGit(t, repo, "config", "user.email", "test@example.com")
	writeAndCommit(t, repo, "base.txt", "base\n", "base")
	runGit(t, repo, "push", "origin", "HEAD:main")

	// The branch adds merged.txt, later squash-merged into main, and pending.txt, not merged.
	runGit(t, repo, "checkout", "-b", "feature")
	writeAndCommit(t, repo, "merged.txt", "merged\n", "merged work")
	writeAndCommit(t, repo, "pending.txt", "pending\n", "pending work")
	runGit(t, repo, "checkout", "-b", "squash", "origin/main")
	if err := os.WriteFile(filepath.Join(repo, "merged.txt"), []byte("merged\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	runGit(t, repo, "add", "merged.txt")
	runGit(t, repo, "commit", "-m", "Merged work (#1)")
	runGit(t, repo, "push", "origin", "HEAD:main")
	runGit(t, repo, "checkout", "feature")
	runGit(t, repo, "fetch", "origin")

	summary, err := NewClient().BranchDiffSummary(context.Background(), repo, "origin/main")
	if err != nil {
		t.Fatalf("BranchDiffSummary: %v", err)
	}
	if summary.FileCount != 1 || len(summary.Files) != 1 || summary.Files[0] != "pending.txt" ||
		summary.Additions != 1 {
		t.Fatalf("expected only pending.txt, got %+v", summary)
	}
}

func writeAndCommit(t *testing.T, repo string, name string, content string, message string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(repo, name), []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	runGit(t, repo, "add", name)
	runGit(t, repo, "commit", "-m", message)
}
