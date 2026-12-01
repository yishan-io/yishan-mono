package home

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestPiExtensionOps_InvokePiWithManagedEnv(t *testing.T) {
	skipHermeticBinaryResolutionOnWindows(t)
	withPiHome(t)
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

	for _, source := range []string{"npm:foo/bar", "git:owner/repo@main", "/tmp/local-ext"} {
		if err := InstallPiExtension(context.Background(), source); err != nil {
			t.Fatalf("InstallPiExtension(%q): %v", source, err)
		}
	}
	if err := UpdatePiExtension(context.Background(), "npm:foo/bar"); err != nil {
		t.Fatalf("UpdatePiExtension: %v", err)
	}
	if err := RemovePiExtension(context.Background(), "npm:pi-web-fetch"); err != nil {
		t.Fatalf("RemovePiExtension: %v", err)
	}

	wantArgs := [][]string{
		{"install", "npm:foo/bar"},
		{"install", "git:owner/repo@main"},
		{"install", "/tmp/local-ext"},
		{"install", "npm:foo/bar"},
		{"uninstall", "npm:pi-web-fetch"},
	}
	if len(calls) != len(wantArgs) {
		t.Fatalf("expected %d pi calls, got %d", len(wantArgs), len(calls))
	}
	expectedAgentDir := filepath.Join(os.Getenv("HOME"), ".yishan", "pi", "agent")
	for index, call := range calls {
		if call.name != fakePiPath {
			t.Fatalf("expected pi command resolved to %q, got %q", fakePiPath, call.name)
		}
		if strings.Join(call.args, "|") != strings.Join(wantArgs[index], "|") {
			t.Fatalf("call %d: expected args %v, got %v", index, wantArgs[index], call.args)
		}
		if !strings.Contains(strings.Join(call.cmd.Env, "\n"), PiAgentDirEnvKey+"="+expectedAgentDir) {
			t.Fatalf(
				"call %d: expected managed pi env %s in %v",
				index,
				PiAgentDirEnvKey+"="+expectedAgentDir,
				call.cmd.Env,
			)
		}
	}
}

func TestRemoveDefaultPiExtensions_UninstallsWithNpmPrefix(t *testing.T) {
	withPiHome(t)
	stubManagedPiEnvWithFakeBinary(t, "pi")
	originalExecCommand := execCommandContext
	defer func() {
		execCommandContext = originalExecCommand
	}()

	var allArgs [][]string
	execCommandContext = func(_ context.Context, name string, args ...string) *exec.Cmd {
		allArgs = append(allArgs, append([]string{}, args...))
		return exec.Command("true")
	}

	if err := RemoveDefaultPiExtensionsContext(context.Background()); err != nil {
		t.Fatalf("RemoveDefaultPiExtensionsContext: %v", err)
	}
	if len(allArgs) != len(defaultPiExtensionNames) {
		t.Fatalf("expected %d uninstall calls, got %d", len(defaultPiExtensionNames), len(allArgs))
	}
	for index, args := range allArgs {
		if len(args) != 2 || args[0] != "uninstall" {
			t.Fatalf("call %d: expected uninstall, got %v", index, args)
		}
		// pi matches removals by source identity — the npm: prefix is required.
		want := "npm:" + defaultPiExtensionNames[index]
		if args[1] != want {
			t.Fatalf("call %d: expected uninstall target %q (source identity), got %q", index, want, args[1])
		}
	}
}

// skipHermeticBinaryResolutionOnWindows skips tests that inject a fake
// extension binary without a PATHEXT extension (pi.exe, npx.cmd): on Windows
// resolution falls through to the real binary on the process PATH, so the
// hermetic path/error assertions cannot hold. (Windows GUI processes keep the
// full user PATH, so the GUI-launch bug class this guards against is rare
// there.)

func TestDefaultPiExtensions_IncludeCodeGraphFromNpm(t *testing.T) {
	found := false
	for _, name := range DefaultPiExtensionNames() {
		if name == "@yishan-io/pi-codegraph" {
			found = true
			break
		}
	}
	if !found {
		t.Fatal("default Pi extensions do not include @yishan-io/pi-codegraph")
	}
	if source := piExtensionInstallSource("@yishan-io/pi-codegraph"); source != "npm:@yishan-io/pi-codegraph" {
		t.Fatalf("codegraph source = %q, want npm:@yishan-io/pi-codegraph", source)
	}
}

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
