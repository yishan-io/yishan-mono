package setup

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEnsureManagedHookAssetsWritesNotifyScripts(t *testing.T) {
	managedRootDir := t.TempDir()
	assets, err := ensureManagedHookAssets(managedRootDir)
	if err != nil {
		t.Fatalf("ensure assets: %v", err)
	}

	for _, path := range []string{
		assets.notifyScriptPath,
		assets.notifyPowerShellScriptPath,
		filepath.Join(managedRootDir, "bin", "claude"),
		filepath.Join(managedRootDir, "bin", "codex"),
		filepath.Join(managedRootDir, "bin", "opencode"),
		filepath.Join(managedRootDir, "bin", "gemini"),
		filepath.Join(managedRootDir, "bin", "pi"),
		filepath.Join(managedRootDir, "bin", "copilot"),
		filepath.Join(managedRootDir, "bin", "cursor"),
		filepath.Join(managedRootDir, "lib", "common.sh"),
		filepath.Join(managedRootDir, "lib", "hook_ingress.sh"),
	} {
		info, err := os.Stat(path)
		if err != nil {
			t.Fatalf("stat %s: %v", path, err)
		}
		if info.Mode().Perm()&0o111 == 0 {
			t.Fatalf("expected %s to be executable, mode %s", path, info.Mode().Perm())
		}
	}

	if assets.managedBinDir != filepath.Join(managedRootDir, "bin") {
		t.Fatalf("expected managed bin dir under managed root, got %s", assets.managedBinDir)
	}
}

func TestManagedHookAssetsCoverSupportedAgents(t *testing.T) {
	managedRootDir := t.TempDir()
	if _, err := ensureManagedHookAssets(managedRootDir); err != nil {
		t.Fatalf("ensure assets: %v", err)
	}

	for _, commandName := range []string{"opencode", "codex", "claude", "gemini", "pi", "copilot", "cursor"} {
		if _, err := os.Stat(filepath.Join(managedRootDir, "bin", commandName)); err != nil {
			t.Fatalf("expected wrapper for supported agent %s: %v", commandName, err)
		}
	}
}

func TestManagedHookAssetsPiLaunchUsesLaunchedEvent(t *testing.T) {
	managedRootDir := t.TempDir()
	if _, err := ensureManagedHookAssets(managedRootDir); err != nil {
		t.Fatalf("ensure assets: %v", err)
	}

	piWrapperRaw, err := os.ReadFile(filepath.Join(managedRootDir, "bin", "pi"))
	if err != nil {
		t.Fatalf("read pi wrapper: %v", err)
	}
	piWrapper := string(piWrapperRaw)
	if !strings.Contains(piWrapper, `notify_event "$AGENT_NAME" "Launched"`) {
		t.Fatalf("expected pi wrapper to emit Launched on CLI launch")
	}
	if strings.Contains(piWrapper, `notify_event "$AGENT_NAME" "Start"`) {
		t.Fatalf("expected pi wrapper not to emit Start on CLI launch")
	}

	geminiWrapperRaw, err := os.ReadFile(filepath.Join(managedRootDir, "bin", "gemini"))
	if err != nil {
		t.Fatalf("read gemini wrapper: %v", err)
	}
	geminiWrapper := string(geminiWrapperRaw)
	if !strings.Contains(geminiWrapper, `notify_event "$AGENT_NAME" "Start"`) {
		t.Fatalf("expected generic wrappers to keep emitting Start on CLI launch")
	}
}

func TestEnsureManagedShellSetupWritesShellWrappers(t *testing.T) {
	managedRootDir := t.TempDir()
	if err := ensureManagedShellSetup(managedRootDir); err != nil {
		t.Fatalf("ensure shell setup: %v", err)
	}

	for _, path := range []string{
		filepath.Join(managedRootDir, "shell", "zsh", ".zshenv"),
		filepath.Join(managedRootDir, "shell", "zsh", ".zprofile"),
		filepath.Join(managedRootDir, "shell", "zsh", ".zshrc"),
		filepath.Join(managedRootDir, "shell", "zsh", ".zlogin"),
		filepath.Join(managedRootDir, "shell", "bash", "rcfile"),
	} {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read shell wrapper %s: %v", path, err)
		}
		content := string(raw)
		if !strings.Contains(content, managedRootDir) {
			t.Fatalf("expected %s to reference managed root dir", path)
		}
	}
}

func TestRemoveManagedAgentRuntimeDoesNotRemovePiExtensions(t *testing.T) {
	homeDir := t.TempDir()
	t.Setenv("HOME", homeDir)
	t.Setenv("YISHAN_HOME", "")

	marker := filepath.Join(homeDir, ".yishan", "pi", "agent", "settings.json")
	if err := os.MkdirAll(filepath.Dir(marker), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(marker, []byte(`{"packages":["npm:test"]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := RemoveManagedAgentRuntime(); err != nil {
		t.Fatalf("remove managed agent runtime: %v", err)
	}
	data, err := os.ReadFile(marker)
	if err != nil || string(data) != `{"packages":["npm:test"]}` {
		t.Fatalf("pi settings changed: %q, %v", data, err)
	}
}

func TestEnsureManagedAgentRuntimeLeavesAgentConfigsToTheDefaultHome(t *testing.T) {
	userHome := t.TempDir()
	t.Setenv("HOME", userHome)
	t.Setenv("YISHAN_HOME", filepath.Join(userHome, ".yishan-dev"))

	EnsureManagedAgentRuntime()

	if _, err := os.Stat(filepath.Join(userHome, ".yishan-dev", "notify.sh")); err != nil {
		t.Fatalf("the home's hook scripts are missing: %v", err)
	}
	if _, err := os.Stat(filepath.Join(userHome, ".claude", "settings.json")); !os.IsNotExist(err) {
		t.Fatalf("another home wrote ~/.claude/settings.json: %v", err)
	}
}
