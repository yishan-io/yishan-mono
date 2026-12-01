package worktree

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"yishan/apps/cli/internal/git"
)

func TestResolveRef(t *testing.T) {
	remote := filepath.Join(t.TempDir(), "remote.git")
	runGit(t, t.TempDir(), "init", "--bare", remote)

	repo := filepath.Join(t.TempDir(), "repo")
	runGit(t, t.TempDir(), "clone", remote, repo)
	runGit(t, repo, "config", "user.name", "Test User")
	runGit(t, repo, "config", "user.email", "test@example.com")

	os.WriteFile(filepath.Join(repo, "seed.txt"), []byte("seed\n"), 0o644)
	runGit(t, repo, "add", "seed.txt")
	runGit(t, repo, "commit", "-m", "seed")
	runGit(t, repo, "push", "origin", "HEAD:main")

	ctx := context.Background()

	// Short ref "origin/main" should resolve to "refs/remotes/origin/main".
	full := resolveRef(ctx, repo, "origin/main")
	if full != "refs/remotes/origin/main" {
		t.Fatalf("expected refs/remotes/origin/main, got %q", full)
	}

	// Empty ref and HEAD should be returned unchanged.
	if got := resolveRef(ctx, repo, ""); got != "" {
		t.Fatalf("expected empty string unchanged, got %q", got)
	}
	if got := resolveRef(ctx, repo, "HEAD"); got != "HEAD" {
		t.Fatalf("expected HEAD unchanged, got %q", got)
	}

	// Non-existent ref should be returned unchanged (graceful fallback).
	if got := resolveRef(ctx, repo, "origin/does-not-exist"); got != "origin/does-not-exist" {
		t.Fatalf("expected original ref unchanged for missing ref, got %q", got)
	}
}

// TestResolveRefWithLocalBranchCollision verifies that when both a local branch
// named "origin/main" and a remote tracking ref "refs/remotes/origin/main"
// exist, resolveRef resolves to the remote tracking ref rather than falling
// back to the ambiguous short name.
// In this state git rev-parse --verify --symbolic-full-name origin/main exits
// 0 but produces empty stdout — the old code returned "origin/main" unchanged.
func TestResolveRefWithLocalBranchCollision(t *testing.T) {
	remote := filepath.Join(t.TempDir(), "remote.git")
	runGit(t, t.TempDir(), "init", "--bare", remote)

	repo := filepath.Join(t.TempDir(), "repo")
	runGit(t, t.TempDir(), "clone", remote, repo)
	runGit(t, repo, "config", "user.name", "Test User")
	runGit(t, repo, "config", "user.email", "test@example.com")

	os.WriteFile(filepath.Join(repo, "seed.txt"), []byte("seed\n"), 0o644)
	runGit(t, repo, "add", "seed.txt")
	runGit(t, repo, "commit", "-m", "seed")
	runGit(t, repo, "push", "origin", "HEAD:main")

	// Create a local branch that shadows the remote-tracking ref name.
	runGit(t, repo, "branch", "origin/main", "HEAD")

	ctx := context.Background()
	full := resolveRef(ctx, repo, "origin/main")
	if full != "refs/remotes/origin/main" {
		t.Fatalf("expected refs/remotes/origin/main, got %q", full)
	}
}

func runGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, string(out))
	}
	return strings.TrimSpace(string(out))
}

func TestAdd_CreatesWorktreeThenRemovesIt(t *testing.T) {
	root := t.TempDir()
	initGitRepo(t, root)
	client := git.NewClient()

	if err := os.WriteFile(filepath.Join(root, "seed.txt"), []byte("seed\n"), 0o644); err != nil {
		t.Fatalf("write seed: %v", err)
	}
	runGit(t, root, "add", "seed.txt")
	runGit(t, root, "commit", "-m", "seed")

	worktreePath := filepath.Join(t.TempDir(), "wt-feature")
	if err := Add(
		context.Background(),
		root,
		"feature/worktree",
		worktreePath,
		true,
		"HEAD",
	); err != nil {
		t.Fatalf("create worktree: %v", err)
	}

	branch := strings.TrimSpace(runGit(t, worktreePath, "rev-parse", "--abbrev-ref", "HEAD"))
	if branch != "feature/worktree" {
		t.Fatalf("expected worktree branch feature/worktree, got %q", branch)
	}
	currentBranch, err := client.CurrentBranch(context.Background(), worktreePath)
	if err != nil {
		t.Fatalf("current branch: %v", err)
	}
	if currentBranch != "feature/worktree" {
		t.Fatalf("expected current branch feature/worktree, got %q", currentBranch)
	}
	mainWorktreePath, err := MainPath(context.Background(), worktreePath)
	if err != nil {
		t.Fatalf("main worktree path: %v", err)
	}
	expectedMainWorktreePath, err := filepath.EvalSymlinks(root)
	if err != nil {
		t.Fatalf("resolve root symlink: %v", err)
	}
	actualMainWorktreePath, err := filepath.EvalSymlinks(mainWorktreePath)
	if err != nil {
		t.Fatalf("resolve main worktree symlink: %v", err)
	}
	if actualMainWorktreePath != expectedMainWorktreePath {
		t.Fatalf("expected main worktree path %q, got %q", root, mainWorktreePath)
	}

	if err := RemoveAt(context.Background(), root, worktreePath, true); err != nil {
		t.Fatalf("remove worktree: %v", err)
	}
	if _, err := os.Stat(worktreePath); !os.IsNotExist(err) {
		t.Fatalf("expected removed worktree path to not exist, err=%v", err)
	}
	if err := RemoveBranch(context.Background(), root, "feature/worktree", true); err != nil {
		t.Fatalf("remove worktree branch: %v", err)
	}
	if branches := strings.TrimSpace(runGit(t, root, "branch", "--list", "feature/worktree")); branches != "" {
		t.Fatalf("expected worktree branch removed, got %q", branches)
	}
}

func TestCreate_LocalBranchCollision(t *testing.T) {
	remote := filepath.Join(t.TempDir(), "remote.git")
	runGit(t, t.TempDir(), "init", "--bare", remote)

	repo := filepath.Join(t.TempDir(), "repo")
	runGit(t, t.TempDir(), "clone", remote, repo)
	runGit(t, repo, "config", "user.name", "Test User")
	runGit(t, repo, "config", "user.email", "test@example.com")

	os.WriteFile(filepath.Join(repo, "seed.txt"), []byte("seed\n"), 0o644)
	runGit(t, repo, "add", "seed.txt")
	runGit(t, repo, "commit", "-m", "seed")
	runGit(t, repo, "push", "origin", "HEAD:main")

	// Introduce the collision: local branch "origin/main" + remote tracking ref.
	runGit(t, repo, "branch", "origin/main", "HEAD")

	ctx := context.Background()
	worktreePath := filepath.Join(t.TempDir(), "wt-collision")
	// Create resolves the ambiguous short ref internally.
	if _, err := Create(ctx, CreateRequest{
		RepoKey: "test/repo", WorkspaceName: "feature/from-collision",
		SourcePath: repo, TargetBranch: "feature/from-collision", SourceBranch: "origin/main",
	}, CreatePaths{SourcePath: repo, WorktreePath: worktreePath, RepoKey: "test/repo"}); err != nil {
		t.Fatalf("Create with local-branch collision: %v", err)
	}

	branch := strings.TrimSpace(runGit(t, worktreePath, "rev-parse", "--abbrev-ref", "HEAD"))
	if branch != "feature/from-collision" {
		t.Fatalf("expected branch feature/from-collision, got %q", branch)
	}
}

// TestWorktreeCreate_AmbiguousRef verifies that worktree creation succeeds
// even when the source branch ref (e.g. "origin/main") is technically ambiguous
// due to a stale packed-ref entry pointing to an older commit while the loose
// ref under refs/remotes/ points to a newer one.

func TestCreate_AmbiguousRef(t *testing.T) {
	remote := filepath.Join(t.TempDir(), "remote.git")
	runGit(t, t.TempDir(), "init", "--bare", remote)

	repo := filepath.Join(t.TempDir(), "repo")
	runGit(t, t.TempDir(), "clone", remote, repo)
	runGit(t, repo, "config", "user.name", "Test User")
	runGit(t, repo, "config", "user.email", "test@example.com")

	// First commit — push to establish origin/main.
	os.WriteFile(filepath.Join(repo, "v1.txt"), []byte("v1\n"), 0o644)
	runGit(t, repo, "add", "v1.txt")
	runGit(t, repo, "commit", "-m", "v1")
	runGit(t, repo, "push", "origin", "HEAD:main")

	// Capture the first commit hash — this will become the stale packed-ref entry.
	staleCommit := strings.TrimSpace(runGit(t, repo, "rev-parse", "origin/main"))

	// Pack all refs so refs/remotes/origin/main lands in packed-refs.
	runGit(t, repo, "pack-refs", "--all")

	// Second commit — push again so the remote advances.
	os.WriteFile(filepath.Join(repo, "v2.txt"), []byte("v2\n"), 0o644)
	runGit(t, repo, "add", "v2.txt")
	runGit(t, repo, "commit", "-m", "v2")
	runGit(t, repo, "push", "origin", "HEAD:main")
	runGit(t, repo, "fetch", "origin")

	// Now refs/remotes/origin/main (loose) points to a newer commit than the
	// packed-ref entry — this is the ambiguous state that caused the bug.
	freshCommit := strings.TrimSpace(runGit(t, repo, "rev-parse", "origin/main"))
	if staleCommit == freshCommit {
		t.Fatal("expected loose ref to diverge from packed-ref after second push")
	}

	worktreePath := filepath.Join(t.TempDir(), "wt-from-ambiguous")
	// Create resolves the ambiguous ref internally (fast path).
	if _, err := Create(context.Background(), CreateRequest{
		RepoKey: "test/repo", WorkspaceName: "feature/from-ambiguous",
		SourcePath: repo, TargetBranch: "feature/from-ambiguous", SourceBranch: "origin/main",
	}, CreatePaths{SourcePath: repo, WorktreePath: worktreePath, RepoKey: "test/repo"}); err != nil {
		t.Fatalf("Create with ambiguous ref: %v", err)
	}

	branch := strings.TrimSpace(runGit(t, worktreePath, "rev-parse", "--abbrev-ref", "HEAD"))
	if branch != "feature/from-ambiguous" {
		t.Fatalf("expected branch feature/from-ambiguous, got %q", branch)
	}

	// The worktree should be at the fresh (non-stale) commit.
	worktreeCommit := strings.TrimSpace(runGit(t, worktreePath, "rev-parse", "HEAD"))
	if worktreeCommit != freshCommit {
		t.Fatalf("expected worktree at fresh commit %q, got %q", freshCommit, worktreeCommit)
	}
}

// initGitRepo creates a repository with a test identity.
func initGitRepo(t *testing.T, root string) {
	t.Helper()
	runGit(t, root, "init")
	runGit(t, root, "config", "user.name", "Test User")
	runGit(t, root, "config", "user.email", "test@example.com")
}
