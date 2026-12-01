package setup

import (
	"context"
	"os/exec"
	"strings"
	"testing"
)

func TestPiInstall_FailureIncludesOutput(t *testing.T) {
	withPiHome(t)
	stubManagedPiEnvWithFakeBinary(t, "pi")
	originalExecCommand := execCommandContext
	defer func() {
		execCommandContext = originalExecCommand
	}()
	execCommandContext = func(_ context.Context, name string, args ...string) *exec.Cmd {
		return exec.Command("false")
	}

	err := InstallPiExtension(context.Background(), "npm:broken-pkg")
	if err == nil {
		t.Fatal("expected error for failing pi command")
	}
	if !strings.Contains(err.Error(), "pi install npm:broken-pkg failed") {
		t.Fatalf("expected command context in error, got %q", err.Error())
	}
	if !strings.Contains(err.Error(), "exit status 1") {
		t.Fatalf("expected wrapped exit error, got %q", err.Error())
	}
}
