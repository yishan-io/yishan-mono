package contextlink

import (
	"os"
	"yishan/apps/cli/internal/workspace"

	"path/filepath"
	"testing"
)

func TestEnsureLink_CreatesSymlinkAndContextDir(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")

	if err := os.MkdirAll(worktreePath, 0o755); err != nil {
		t.Fatalf("setup worktree: %v", err)
	}

	if err := EnsureLink(contextPath, worktreePath); err != nil {
		t.Fatalf("EnsureContextLink: %v", err)
	}

	contextInfo, err := os.Stat(contextPath)
	if err != nil {
		t.Fatalf("context dir not created: %v", err)
	}
	if !contextInfo.IsDir() {
		t.Fatalf("context path is not a directory")
	}

	linkPath := filepath.Join(worktreePath, workspace.ContextLinkName())
	linkInfo, err := os.Lstat(linkPath)
	if err != nil {
		t.Fatalf("context link not created: %v", err)
	}
	if linkInfo.Mode()&os.ModeSymlink == 0 {
		t.Fatalf("context entry is not a symlink: mode=%s", linkInfo.Mode())
	}

	target, err := os.Readlink(linkPath)
	if err != nil {
		t.Fatalf("readlink: %v", err)
	}
	if target != contextPath {
		t.Fatalf("symlink target mismatch: got %q want %q", target, contextPath)
	}
}

func TestEnsureLink_IsIdempotent(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")

	if err := os.MkdirAll(worktreePath, 0o755); err != nil {
		t.Fatalf("setup worktree: %v", err)
	}

	if err := EnsureLink(contextPath, worktreePath); err != nil {
		t.Fatalf("first call: %v", err)
	}
	if err := EnsureLink(contextPath, worktreePath); err != nil {
		t.Fatalf("second call: %v", err)
	}

	target, err := os.Readlink(filepath.Join(worktreePath, workspace.ContextLinkName()))
	if err != nil {
		t.Fatalf("readlink: %v", err)
	}
	if target != contextPath {
		t.Fatalf("symlink target mismatch after re-run: got %q want %q", target, contextPath)
	}
}

func TestEnsureLink_ReplacesStaleSymlink(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	staleTarget := filepath.Join(root, "old-context")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")

	if err := os.MkdirAll(worktreePath, 0o755); err != nil {
		t.Fatalf("setup worktree: %v", err)
	}
	if err := os.MkdirAll(staleTarget, 0o755); err != nil {
		t.Fatalf("setup stale target: %v", err)
	}
	linkPath := filepath.Join(worktreePath, workspace.ContextLinkName())
	if err := os.Symlink(staleTarget, linkPath); err != nil {
		t.Fatalf("setup stale symlink: %v", err)
	}

	if err := EnsureLink(contextPath, worktreePath); err != nil {
		t.Fatalf("EnsureContextLink: %v", err)
	}

	target, err := os.Readlink(linkPath)
	if err != nil {
		t.Fatalf("readlink: %v", err)
	}
	if target != contextPath {
		t.Fatalf("symlink target not refreshed: got %q want %q", target, contextPath)
	}
}

func TestEnsureLink_PreservesExistingDirectory(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")
	existingContextDir := filepath.Join(worktreePath, workspace.ContextLinkName())

	if err := os.MkdirAll(existingContextDir, 0o755); err != nil {
		t.Fatalf("setup existing dir: %v", err)
	}
	sentinel := filepath.Join(existingContextDir, "user-notes.md")
	if err := os.WriteFile(sentinel, []byte("keep me"), 0o644); err != nil {
		t.Fatalf("write sentinel: %v", err)
	}

	if err := EnsureLink(contextPath, worktreePath); err != nil {
		t.Fatalf("EnsureContextLink: %v", err)
	}

	info, err := os.Lstat(existingContextDir)
	if err != nil {
		t.Fatalf("stat existing dir: %v", err)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		t.Fatalf("existing user directory was replaced with a symlink")
	}
	if _, err := os.Stat(sentinel); err != nil {
		t.Fatalf("sentinel file lost: %v", err)
	}
}

func TestRemoveContextLink_RemovesOwnedSymlink(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")

	if err := os.MkdirAll(worktreePath, 0o755); err != nil {
		t.Fatalf("setup worktree: %v", err)
	}
	if err := EnsureLink(contextPath, worktreePath); err != nil {
		t.Fatalf("seed link: %v", err)
	}

	if err := removeContextLink(contextPath, worktreePath); err != nil {
		t.Fatalf("removeContextLink: %v", err)
	}

	if _, err := os.Lstat(filepath.Join(worktreePath, workspace.ContextLinkName())); !os.IsNotExist(err) {
		t.Fatalf("expected link removed, got err=%v", err)
	}
}

func TestRemoveContextLink_LeavesNonSymlinkAlone(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")
	userDir := filepath.Join(worktreePath, workspace.ContextLinkName())

	if err := os.MkdirAll(userDir, 0o755); err != nil {
		t.Fatalf("setup user dir: %v", err)
	}
	sentinel := filepath.Join(userDir, "notes.md")
	if err := os.WriteFile(sentinel, []byte("keep me"), 0o644); err != nil {
		t.Fatalf("write sentinel: %v", err)
	}

	if err := removeContextLink(contextPath, worktreePath); err != nil {
		t.Fatalf("removeContextLink: %v", err)
	}

	if _, err := os.Stat(sentinel); err != nil {
		t.Fatalf("user data lost: %v", err)
	}
}

func TestRemoveContextLink_LeavesUnrelatedSymlinkAlone(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	otherTarget := filepath.Join(root, "elsewhere")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")

	if err := os.MkdirAll(worktreePath, 0o755); err != nil {
		t.Fatalf("setup worktree: %v", err)
	}
	if err := os.MkdirAll(otherTarget, 0o755); err != nil {
		t.Fatalf("setup other target: %v", err)
	}
	linkPath := filepath.Join(worktreePath, workspace.ContextLinkName())
	if err := os.Symlink(otherTarget, linkPath); err != nil {
		t.Fatalf("setup unrelated symlink: %v", err)
	}

	if err := removeContextLink(contextPath, worktreePath); err != nil {
		t.Fatalf("removeContextLink: %v", err)
	}

	target, err := os.Readlink(linkPath)
	if err != nil {
		t.Fatalf("readlink: %v", err)
	}
	if target != otherTarget {
		t.Fatalf("unrelated symlink replaced: target=%q", target)
	}
}

func TestRemoveContextLink_NoOpWhenMissing(t *testing.T) {
	root := t.TempDir()
	contextPath := filepath.Join(root, "contexts", "repo_abc")
	worktreePath := filepath.Join(root, "worktrees", "repo_abc", "feature-x")

	if err := os.MkdirAll(worktreePath, 0o755); err != nil {
		t.Fatalf("setup worktree: %v", err)
	}

	if err := removeContextLink(contextPath, worktreePath); err != nil {
		t.Fatalf("removeContextLink missing should be no-op, got %v", err)
	}
}

func TestEnsureLink_OtherHomeLinksOnlyItsOwnWorktrees(t *testing.T) {
	root := t.TempDir()
	yishanHome := filepath.Join(root, "yishan-dev")
	t.Setenv("YISHAN_HOME", yishanHome)
	contextPath := filepath.Join(yishanHome, "contexts", "repo_abc")
	ownWorktree := filepath.Join(yishanHome, "worktrees", "repo_abc", "feature-x")
	userClone := filepath.Join(root, "code", "repo")
	for _, dir := range []string{ownWorktree, userClone} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}

	if err := EnsureLink(contextPath, ownWorktree); err != nil {
		t.Fatalf("EnsureLink(own worktree): %v", err)
	}
	if err := EnsureLink(contextPath, userClone); err != nil {
		t.Fatalf("EnsureLink(user clone): %v", err)
	}

	if _, err := os.Lstat(filepath.Join(ownWorktree, workspace.ContextLinkName())); err != nil {
		t.Fatalf("own worktree has no context link: %v", err)
	}
	if _, err := os.Lstat(filepath.Join(userClone, workspace.ContextLinkName())); !os.IsNotExist(err) {
		t.Fatalf("user clone has a context link from another home: %v", err)
	}
}

func TestEnsureLink_DevelopmentHomeLinksClonesUnderItsOwnName(t *testing.T) {
	root := t.TempDir()
	yishanHome := filepath.Join(root, ".yishan-dev")
	t.Setenv("YISHAN_HOME", yishanHome)
	contextPath := filepath.Join(yishanHome, "contexts", "repo_abc")
	userClone := filepath.Join(root, "code", "repo")
	if err := os.MkdirAll(userClone, 0o755); err != nil {
		t.Fatal(err)
	}
	defaultLink := filepath.Join(userClone, ".my-context")
	if err := os.Symlink(filepath.Join(root, ".yishan", "contexts", "repo_abc"), defaultLink); err != nil {
		t.Fatal(err)
	}

	if err := EnsureLink(contextPath, userClone); err != nil {
		t.Fatalf("EnsureLink(user clone): %v", err)
	}

	target, err := os.Readlink(filepath.Join(userClone, ".dev-context"))
	if err != nil || target != contextPath {
		t.Fatalf(".dev-context = %q, %v; want %q", target, err, contextPath)
	}
	if target, _ := os.Readlink(defaultLink); target != filepath.Join(root, ".yishan", "contexts", "repo_abc") {
		t.Fatalf("default home's link changed to %q", target)
	}
}
