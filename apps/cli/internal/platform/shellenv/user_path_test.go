package shellenv

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// fakeShell writes a shell that, run as a login shell, reports path as its PATH.
func fakeShell(t *testing.T, path string) string {
	t.Helper()
	shell := filepath.Join(t.TempDir(), "fakesh")
	if err := os.WriteFile(shell, []byte("#!/bin/sh\nprintf %s '"+path+"'\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	return shell
}

func TestFreshUserPathPutsTheLoginShellPathFirst(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("reads the PATH of a POSIX login shell")
	}
	got := FreshUserPath("/usr/bin:/bin", fakeShell(t, "/login/bin:/usr/bin"))
	if !strings.HasPrefix(got, "/login/bin:/usr/bin:/bin") {
		t.Fatalf("PATH = %q", got)
	}
	if strings.Count(got, "/usr/bin:") > 1 {
		t.Fatalf("PATH repeats /usr/bin: %q", got)
	}
}

func TestFreshUserPathReadsTheShellEachTime(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("reads the PATH of a POSIX login shell")
	}
	shell := fakeShell(t, "/first/bin")
	if got := FreshUserPath("/usr/bin", shell); !strings.HasPrefix(got, "/first/bin:") {
		t.Fatalf("PATH = %q", got)
	}
	if err := os.WriteFile(shell, []byte("#!/bin/sh\nprintf %s '/second/bin'\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	if got := FreshUserPath("/usr/bin", shell); !strings.HasPrefix(got, "/second/bin:/usr/bin") {
		t.Fatalf("PATH after the shell changed = %q", got)
	}
}

func TestFreshUserPathKeepsTheBasePathWithoutALoginShell(t *testing.T) {
	failing := filepath.Join(t.TempDir(), "missing-shell")
	if got := FreshUserPath("/usr/bin:/bin", failing); !strings.HasPrefix(got, "/usr/bin:/bin") {
		t.Fatalf("PATH = %q", got)
	}
}
