package home

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestResolveManagedWindowsBinaryInPath_UsesPathAndPATHEXTExtensionOrder(t *testing.T) {
	firstDir := t.TempDir()
	secondDir := t.TempDir()
	want := filepath.Join(secondDir, "pi.EXE")
	if err := os.WriteFile(want, nil, 0o755); err != nil {
		t.Fatalf("write managed shim: %v", err)
	}
	got := ResolveManagedWindowsBinaryInPath(
		"pi",
		strings.Join([]string{"", firstDir, secondDir}, ":"),
		" .CMD; .EXE; ",
		":",
		func(candidate string) bool {
			info, err := os.Stat(candidate)
			return err == nil && !info.IsDir()
		},
	)
	if got != want {
		t.Fatalf("managed Windows shim = %q, want %q", got, want)
	}
}

func TestNewPiCommand_ResolvesPiAgainstManagedEnvPath(t *testing.T) {
	skipHermeticBinaryResolutionOnWindows(t)
	withPiHome(t)
	fakePiPath := stubManagedPiEnvWithFakeBinary(t, "pi")

	cmd, err := newPiCommand(context.Background(), "install", "npm:foo/bar")
	if err != nil {
		t.Fatalf("newPiCommand: %v", err)
	}
	if cmd.Path != fakePiPath {
		t.Fatalf("cmd.Path = %q, want resolved fake pi %q", cmd.Path, fakePiPath)
	}
	if got := strings.Join(cmd.Args[1:], " "); got != "install npm:foo/bar" {
		t.Fatalf("args = %q, want %q", got, "install npm:foo/bar")
	}
	expectedAgentDir := filepath.Join(os.Getenv("HOME"), ".yishan", "pi", "agent")
	if !strings.Contains(strings.Join(cmd.Env, "\n"), PiAgentDirEnvKey+"="+expectedAgentDir) {
		t.Fatalf("expected managed pi env %s in %v", PiAgentDirEnvKey+"="+expectedAgentDir, cmd.Env)
	}
}

func TestNewPiCommand_FailsWhenPiNotResolvable(t *testing.T) {
	skipHermeticBinaryResolutionOnWindows(t)
	withPiHome(t)
	original := managedPiEnvBase
	managedPiEnvBase = func() []string { return []string{"PATH="} }
	t.Cleanup(func() { managedPiEnvBase = original })

	if _, err := newPiCommand(context.Background(), "install", "npm:foo"); err == nil {
		t.Fatal("expected error when pi is not resolvable")
	}
}
