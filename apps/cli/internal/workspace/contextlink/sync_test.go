package contextlink

import (
	"os"
	"yishan/apps/cli/internal/workspace"

	"path/filepath"
	"testing"
)

func TestSync_RequiresRepoKey(t *testing.T) {
	if _, err := Sync(SyncRequest{RepoKey: "", Enabled: true}); err == nil {
		t.Fatalf("expected error for empty repoKey")
	}
}

func TestSync_RejectsAbsoluteRepoKey(t *testing.T) {
	if _, err := Sync(SyncRequest{RepoKey: "/etc", Enabled: true}); err == nil {
		t.Fatalf("expected error for absolute repoKey")
	}
}

// Note: SyncContextLink uses defaultContextPath which dereferences the user
// home dir. We exercise it indirectly by overriding HOME and only using
// /tmp-ish paths, validating that the call returns a result and the per-path
// outcomes line up with input shape (empty input, dedup).

func TestSync_ResultShape(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")

	res, err := Sync(SyncRequest{
		RepoKey:       "repo_abc",
		Enabled:       true,
		WorktreePaths: []string{},
	})
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(res.Updated) != 0 || len(res.Errors) != 0 {
		t.Fatalf("unexpected result for empty input: %+v", res)
	}
}

func TestSync_RejectsEmptyAndRelativePaths(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("YISHAN_HOME", "")

	res, err := Sync(SyncRequest{
		RepoKey:       "repo_abc",
		Enabled:       true,
		WorktreePaths: []string{"", "relative/path", "./also-relative"},
	})
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(res.Updated) != 0 {
		t.Fatalf("expected no updates for invalid inputs, got %+v", res)
	}
	if len(res.Skipped) != 1 {
		t.Fatalf("expected 1 skipped (empty), got %+v", res)
	}
	for _, raw := range []string{"relative/path", "./also-relative"} {
		if msg, ok := res.Errors[raw]; !ok || msg == "" {
			t.Fatalf("expected error entry for %q, got %+v", raw, res.Errors)
		}
	}
}

func TestSync_AcceptsTildePaths(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("YISHAN_HOME", "")

	worktreeDir := filepath.Join(home, "wt")
	if err := os.MkdirAll(worktreeDir, 0o755); err != nil {
		t.Fatalf("setup worktree: %v", err)
	}

	res, err := Sync(SyncRequest{
		RepoKey:       "repo_abc",
		Enabled:       true,
		WorktreePaths: []string{"~/wt"},
	})
	if err != nil {
		t.Fatalf("sync: %v", err)
	}
	if len(res.Updated) != 1 {
		t.Fatalf("expected 1 updated for ~ path, got %+v", res)
	}
	if _, err := os.Lstat(filepath.Join(worktreeDir, workspace.ContextLinkName())); err != nil {
		t.Fatalf("expected symlink at %s, got %v", worktreeDir, err)
	}
}

func TestSync_AppliesEnabledThenDisabledAcrossWorktrees(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("YISHAN_HOME", "")

	repoKey := "repo_abc"
	worktreeA := filepath.Join(home, "wt-a")
	worktreeB := filepath.Join(home, "wt-b")
	for _, p := range []string{worktreeA, worktreeB} {
		if err := os.MkdirAll(p, 0o755); err != nil {
			t.Fatalf("setup %s: %v", p, err)
		}
	}

	enableRes, err := Sync(SyncRequest{
		RepoKey:       repoKey,
		Enabled:       true,
		WorktreePaths: []string{worktreeA, worktreeB, worktreeA},
	})
	if err != nil {
		t.Fatalf("enable: %v", err)
	}
	if len(enableRes.Updated) != 2 {
		t.Fatalf("expected 2 updated, got %+v", enableRes)
	}

	for _, p := range []string{worktreeA, worktreeB} {
		linkPath := filepath.Join(p, workspace.ContextLinkName())
		info, err := os.Lstat(linkPath)
		if err != nil {
			t.Fatalf("expected link at %s: %v", linkPath, err)
		}
		if info.Mode()&os.ModeSymlink == 0 {
			t.Fatalf("expected symlink at %s", linkPath)
		}
	}

	disableRes, err := Sync(SyncRequest{
		RepoKey:       repoKey,
		Enabled:       false,
		WorktreePaths: []string{worktreeA, worktreeB},
	})
	if err != nil {
		t.Fatalf("disable: %v", err)
	}
	if len(disableRes.Updated) != 2 {
		t.Fatalf("expected 2 updated on disable, got %+v", disableRes)
	}

	for _, p := range []string{worktreeA, worktreeB} {
		if _, err := os.Lstat(filepath.Join(p, workspace.ContextLinkName())); !os.IsNotExist(err) {
			t.Fatalf("expected link removed at %s, got err=%v", p, err)
		}
	}
}
