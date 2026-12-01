package files

import (
	"context"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestFS_List_CheckIgnoreFailures(t *testing.T) {
	for _, script := range []string{
		"exit 128",
		"printf 'visible.txt\\0'; exit 128",
		"exit 1",
		"exit 0",
		"missing",
		"non-git",
	} {
		for _, path := range []string{"", "child"} {
			t.Run(script+path, func(t *testing.T) { assertCheckIgnoreResult(t, script, path) })
		}
	}
}

func assertCheckIgnoreResult(t *testing.T, script, path string) {
	t.Helper()
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "child"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, path, "visible.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	svc := NewFS(nil)
	svc.gitCommand = func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
		command := script
		if script == "non-git" {
			command = "printf 'fatal: not a git repository (or any of the parent directories): .git\\n' >&2; exit 128"
		}
		if len(args) > 2 && args[2] == "rev-parse" {
			command = "printf true"
		}
		return exec.CommandContext(ctx, "/bin/sh", "-c", command), script != "missing"
	}
	wantError := strings.Contains(script, "128")
	for attempt := 0; attempt < 2; attempt++ {
		entries, err := svc.List(context.Background(), root, path, false)
		if (err != nil) != wantError || (wantError && entries != nil) {
			t.Fatalf("entries=%v err=%v wantError=%v", entries, err, wantError)
		}
	}
}

func TestFS_List_PreservesWhitespaceNames(t *testing.T) {
	root := t.TempDir()
	initGitRepo(t, root)
	for _, name := range []string{" notes.log", "notes.log", "tail.log "} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(
		filepath.Join(root, ".gitignore"),
		[]byte("/ notes.log\n/tail.log\\ \n"),
		0o644,
	); err != nil {
		t.Fatal(err)
	}
	for _, recursive := range []bool{false, true} {
		entries, err := NewFS(nil).List(context.Background(), root, "", recursive)
		if err != nil {
			t.Fatal(err)
		}
		byPath := map[string]Entry{}
		for _, entry := range entries {
			byPath[entry.Path] = entry
		}
		for name, wantIgnored := range map[string]bool{" notes.log": true, "notes.log": false, "tail.log ": true} {
			entry, exists := byPath[name]
			if !exists || entry.IsIgnored != wantIgnored {
				t.Fatalf("recursive=%t name=%q entries=%v", recursive, name, entries)
			}
		}
	}
}

func TestFS_List_TrackedDeletionAndRename(t *testing.T) {
	root := t.TempDir()
	initGitRepo(t, root)
	for _, name := range []string{"deleted.txt", "old.txt"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("tracked"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if output, err := exec.Command("git", "-C", root, "add", ".").CombinedOutput(); err != nil {
		t.Fatalf("%s: %v", output, err)
	}
	svc := NewFS(nil)
	if _, err := svc.List(context.Background(), root, "", true); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(filepath.Join(root, "deleted.txt")); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(filepath.Join(root, "old.txt"), filepath.Join(root, "new.txt")); err != nil {
		t.Fatal(err)
	}
	entries, err := svc.List(context.Background(), root, "", true)
	if err != nil || len(entries) != 1 || entries[0].Path != "new.txt" || entries[0].Size != 7 {
		t.Fatalf("entries=%v err=%v", entries, err)
	}
}

func TestFS_List_OperationalGitFailureDoesNotWalk(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, ".git"), []byte("gitdir: missing-metadata\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(
		filepath.Join(root, "visible.txt"),
		[]byte("must not return partial success"),
		0o644,
	); err != nil {
		t.Fatal(err)
	}
	entries, err := NewFS(nil).List(context.Background(), root, "", true)
	if err == nil || entries != nil {
		t.Fatalf("operational git failure returned entries=%v, err=%v", entries, err)
	}
}

func TestFS_List_GitFailureClassification(t *testing.T) {
	cases := []struct {
		name, probe, normal, ignored   string
		available, wantError, wantWalk bool
	}{
		{"success", "printf true", "printf 'visible.txt\\0'", "exit 0", true, false, false},
		{
			"non-git",
			"printf 'fatal: not a git repository (or any of the parent directories): .git\\n'; exit 128",
			"",
			"",
			true,
			false,
			true,
		},
		{
			"mount-boundary",
			"printf 'fatal: not a git repository (or any parent up to mount point /)\\nStopping at filesystem " +
				"boundary (GIT_DISCOVERY_ACROSS_FILESYSTEM not set).\\n'; exit 128",
			"",
			"",
			true,
			false,
			true,
		},
		{"unavailable", "", "", "", false, false, true},
		{"operational-probe-128", "echo fatal: permission denied; exit 128", "", "", true, true, false},
		{"operational-list-128", "printf true", "echo fatal: index corrupt >&2; exit 128", "", true, true, false},
		{"ignored-list-failure", "printf true", "printf 'visible.txt\\0'", "exit 128", true, true, false},
	}
	for _, scenario := range cases {
		t.Run(scenario.name, func(t *testing.T) {
			assertGitListingScenario(
				t,
				scenario.probe,
				scenario.normal,
				scenario.ignored,
				scenario.available,
				scenario.wantError,
				scenario.wantWalk,
			)
		})
	}
}

func assertGitListingScenario(t *testing.T, probe, normal, ignored string, available, wantError, wantWalk bool) {
	t.Helper()
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "visible.txt"), []byte("hello"), 0o644); err != nil {
		t.Fatal(err)
	}
	svc := NewFS(nil)
	svc.gitCommand = scriptedGit(probe, normal, ignored, available)
	didWalk := false
	svc.walkDir = func(root string, visit fs.WalkDirFunc) error { didWalk = true; return filepath.WalkDir(root, visit) }
	entries, err := svc.List(context.Background(), root, "", true)
	if (err != nil) != wantError || didWalk != wantWalk {
		t.Fatalf("entries=%v err=%v walked=%v", entries, err, didWalk)
	}
	if wantError && entries != nil {
		t.Fatalf("partial success: %v", entries)
	}
	if !wantError && (len(entries) != 1 || entries[0].Size != 5) {
		t.Fatalf("missing metadata: %v", entries)
	}
}

func scriptedGit(probe, normal, ignored string, available bool) func(context.Context, ...string) (*exec.Cmd, bool) {
	return func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
		script := "exit 1"
		if len(args) > 2 && args[2] == "rev-parse" {
			script = probe
		}
		if len(args) > 2 && args[2] == "ls-files" {
			script = normal
			if strings.Contains(strings.Join(args, " "), "--ignored") {
				script = ignored
			}
		}
		return exec.CommandContext(ctx, "/bin/sh", "-c", script), available
	}
}

func TestFS_List_GitPathSkipsIgnoreRecheck(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"tracked.txt", "ignored.log"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	var revParseCalls, lsFilesCalls, checkIgnoreCalls int
	svc := NewFS(nil)
	svc.gitCommand = func(ctx context.Context, args ...string) (*exec.Cmd, bool) {
		script := "exit 1"
		switch {
		case len(args) > 2 && args[2] == "rev-parse":
			revParseCalls++
			script = "printf true"
		case len(args) > 2 && args[2] == "ls-files":
			lsFilesCalls++
			script = "printf 'tracked.txt\\0'"
			if strings.Contains(strings.Join(args, " "), "--ignored") {
				script = "printf 'ignored.log\\0'"
			}
		case len(args) > 2 && args[2] == "check-ignore":
			checkIgnoreCalls++
		}
		return exec.CommandContext(ctx, "/bin/sh", "-c", script), true
	}

	entries, err := svc.List(context.Background(), root, "", true)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if revParseCalls != 1 || lsFilesCalls != 2 {
		t.Fatalf("unexpected git subprocess counts: rev-parse=%d ls-files=%d", revParseCalls, lsFilesCalls)
	}
	if checkIgnoreCalls != 0 {
		t.Fatalf("recursive git listing ran %d check-ignore subprocesses, want 0", checkIgnoreCalls)
	}

	ignoredByPath := map[string]bool{}
	for _, entry := range entries {
		ignoredByPath[entry.Path] = entry.IsIgnored
	}
	if len(entries) != 2 {
		t.Fatalf("entries=%v", entries)
	}
	if ignoredByPath["tracked.txt"] {
		t.Fatalf("tracked.txt unexpectedly ignored")
	}
	if !ignoredByPath["ignored.log"] {
		t.Fatalf("ignored.log not marked ignored from ls-files output")
	}
}
