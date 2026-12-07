package shellenv

import (
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

// fakeShell writes a shell that, run as a login shell, prints output.
func fakeShell(t *testing.T, output string) string {
	t.Helper()
	shell := filepath.Join(t.TempDir(), "fakesh")
	if err := os.WriteFile(shell, []byte("#!/bin/sh\nprintf '"+output+"'\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	return shell
}

func TestUserPathPutsTheLoginShellPathFirst(t *testing.T) {
	got := UserPath("/usr/bin:/bin", "/login/bin:/usr/bin")
	if !strings.HasPrefix(got, "/login/bin:/usr/bin:/bin") {
		t.Fatalf("PATH = %q", got)
	}
	if strings.Count(got, "/usr/bin:") > 1 {
		t.Fatalf("PATH repeats /usr/bin: %q", got)
	}
}

func TestUserPathKeepsTheBasePathWithoutALoginShellPath(t *testing.T) {
	if got := UserPath("/usr/bin:/bin", ""); !strings.HasPrefix(got, "/usr/bin:/bin") {
		t.Fatalf("PATH = %q", got)
	}
}

func TestReadLoginShellEnvSkipsWhatTheShellFilesPrint(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("reads the environment of a POSIX login shell")
	}
	shell := fakeShell(t, `welcome\nHTTPS_PROXY=ignored\0PATH=/login/bin\0HTTPS_PROXY=http://proxy:8080\0`)
	got := ReadLoginShellEnv(shell)
	want := []string{"PATH=/login/bin", "HTTPS_PROXY=http://proxy:8080"}
	if !slices.Equal(got, want) {
		t.Fatalf("env = %q, want %q", got, want)
	}
}

func TestReadLoginShellEnvIsNilWithoutALoginShell(t *testing.T) {
	if got := ReadLoginShellEnv(filepath.Join(t.TempDir(), "missing-shell")); got != nil {
		t.Fatalf("env = %q", got)
	}
}

func TestProxyEnvKeepsOnlySetProxyVariables(t *testing.T) {
	got := ProxyEnv([]string{"PATH=/bin", "HTTPS_PROXY=http://proxy:8080", "http_proxy=http://proxy:8080",
		"NO_PROXY=localhost", "ALL_PROXY="})
	want := map[string]string{
		"HTTPS_PROXY": "http://proxy:8080", "http_proxy": "http://proxy:8080", "NO_PROXY": "localhost",
	}
	if len(got) != len(want) {
		t.Fatalf("proxy env = %v, want %v", got, want)
	}
	for key, value := range want {
		if got[key] != value {
			t.Fatalf("proxy env = %v, want %v", got, want)
		}
	}
}
