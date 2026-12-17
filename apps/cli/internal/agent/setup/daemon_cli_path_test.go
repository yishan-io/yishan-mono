package setup

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	agentenv "yishan/apps/cli/internal/agent/env"
)

// writeFakeCLI writes an executable that prints name and its arguments.
func writeFakeCLI(t *testing.T, dir string, name string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	script := "#!/bin/sh\necho " + name + " \"$@\"\n"
	if err := os.WriteFile(path, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

// runScript runs a shell script with env on top of a minimal environment.
func runScript(t *testing.T, script string, env ...string) string {
	t.Helper()
	command := exec.Command("bash", script)
	command.Env = append([]string{"PATH=" + os.Getenv("PATH"), "HOME=" + t.TempDir()}, env...)
	output, err := command.CombinedOutput()
	if err != nil {
		t.Fatalf("%s: %v\n%s", script, err, output)
	}
	return strings.TrimSpace(string(output))
}

func TestMemoryHookCallsTheDaemonCLI(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("memory_hook.sh runs on Unix")
	}
	dir := t.TempDir()
	daemonCLI := writeFakeCLI(t, dir, "daemon-cli")
	manualCLI := writeFakeCLI(t, dir, "manual-cli")

	got := runScript(t, "assets/memory_hook.sh", "YISHAN_WORKSPACE_ID=ws",
		agentenv.CLIPathKey+"="+daemonCLI, "YISHAN_CLI_PATH="+manualCLI)
	if got != "daemon-cli memory render --claude-hook" {
		t.Fatalf("the daemon CLI must win over YISHAN_CLI_PATH, got %q", got)
	}

	// A terminal from a daemon that still exports only YISHAN_CLI_PATH.
	got = runScript(t, "assets/memory_hook.sh", "YISHAN_WORKSPACE_ID=ws", "YISHAN_CLI_PATH="+manualCLI)
	if got != "manual-cli memory render --claude-hook" {
		t.Fatalf("expected the YISHAN_CLI_PATH fallback, got %q", got)
	}

	// An older CLI refuses --claude-hook: the hook renders without it.
	oldCLI := filepath.Join(dir, "old-cli")
	script := "#!/bin/sh\n[ \"$3\" = --claude-hook ] && exit 1\necho old-cli \"$@\"\n"
	if err := os.WriteFile(oldCLI, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	got = runScript(t, "assets/memory_hook.sh", "YISHAN_WORKSPACE_ID=ws", agentenv.CLIPathKey+"="+oldCLI)
	if got != "old-cli memory render" {
		t.Fatalf("expected a render without --claude-hook, got %q", got)
	}
}

func TestClaudeWrapperStatusLineCallsTheDaemonCLI(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the claude wrapper runs on Unix")
	}
	root := t.TempDir()
	for path, content := range map[string]string{
		"bin/claude":          claudeWrapperScript,
		"lib/common.sh":       commonLibScript,
		"lib/hook_ingress.sh": hookIngressLibScript,
	} {
		if err := writeTextFileIfChanged(filepath.Join(root, path), content, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	realBinDir := t.TempDir()
	writeFakeCLI(t, realBinDir, "claude")
	cliDir := t.TempDir()
	daemonCLI := writeFakeCLI(t, cliDir, "daemon-cli")
	manualCLI := writeFakeCLI(t, cliDir, "manual-cli")
	wrapper := filepath.Join(root, "bin", "claude")
	path := "PATH=" + realBinDir + string(os.PathListSeparator) + os.Getenv("PATH")

	got := runScript(t, wrapper, path, "MANAGED_BIN_DIR="+filepath.Join(root, "bin"),
		agentenv.CLIPathKey+"="+daemonCLI, "YISHAN_CLI_PATH="+manualCLI)
	if !strings.Contains(got, "'"+daemonCLI+"' claude-statusline") || strings.Contains(got, manualCLI) {
		t.Fatalf("the status line must call the daemon CLI, got %q", got)
	}

	got = runScript(t, wrapper, path, "MANAGED_BIN_DIR="+filepath.Join(root, "bin"), "YISHAN_CLI_PATH="+manualCLI)
	if !strings.Contains(got, "'"+manualCLI+"' claude-statusline") {
		t.Fatalf("expected the YISHAN_CLI_PATH fallback, got %q", got)
	}
}
