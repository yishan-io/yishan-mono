package home

import (
	"context"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestEnsureDefaultPiExtensionsUseManagedPiAgentDir(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	fakePiPath := stubManagedPiEnvWithFakeBinary(t, "pi")

	originalExecCommand := execCommandContext
	defer func() {
		execCommandContext = originalExecCommand
	}()

	type recordedCall struct {
		name string
		args []string
		cmd  *exec.Cmd
	}
	calls := make([]recordedCall, 0, 5)
	execCommandContext = func(_ context.Context, name string, args ...string) *exec.Cmd {
		cmd := exec.Command("true")
		calls = append(calls, recordedCall{name: name, args: append([]string{}, args...), cmd: cmd})
		return cmd
	}

	if err := EnsureDefaultPiExtensions(); err != nil {
		t.Fatalf("ensure default pi extensions: %v", err)
	}
	if len(calls) != len(defaultPiExtensionNames) {
		t.Fatalf("expected %d pi extension install calls, got %d", len(defaultPiExtensionNames), len(calls))
	}

	expectedAgentDir := filepath.Join(homeDir, ".yishan", "pi", "agent")
	expectedArgs := [][]string{
		{"install", piExtensionInstallSource(piNotifyExtensionName)},
		{"install", piExtensionInstallSource(piSubagentsExtensionName)},
		{"install", piExtensionInstallSource(piMemoryExtensionName)},
		{"install", piExtensionInstallSource(piTaskExtensionName)},
		{"install", piExtensionInstallSource(piDevFlowExtensionName)},
		{"install", piExtensionInstallSource(piWorkspaceExtensionName)},
		{"install", piExtensionInstallSource(piAskExtensionName)},
		{"install", piExtensionInstallSource(piLspExtensionName)},
		{"install", "npm:@yishan-io/pi-codegraph"},
	}
	for index, call := range calls {
		if call.name != fakePiPath {
			t.Fatalf("expected pi command resolved to %q, got %q", fakePiPath, call.name)
		}
		if strings.Join(call.args, "|") != strings.Join(expectedArgs[index], "|") {
			t.Fatalf("expected args %v, got %v", expectedArgs[index], call.args)
		}
		if !strings.Contains(strings.Join(call.cmd.Env, "\n"), PiAgentDirEnvKey+"="+expectedAgentDir) {
			t.Fatalf("expected managed pi env in %v", call.cmd.Env)
		}
	}
}
