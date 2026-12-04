package setup

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"

	"github.com/rs/zerolog/log"

	hooksetup "yishan/apps/cli/internal/agent/setup/hooks"
	"yishan/apps/cli/internal/platform/config"
)

// EnsureManagedAgentRuntime materializes managed agent wrapper assets and hook configuration.
func EnsureManagedAgentRuntime() {
	managedRootDir, err := config.HomeDir()
	if err != nil {
		log.Warn().Err(err).Msg("failed to resolve agent hook root")
		return
	}
	assets, err := ensureManagedHookAssets(managedRootDir)
	if err != nil {
		log.Warn().Err(err).Msg("failed to materialize agent hook assets")
		return
	}
	if err := ensureManagedShellSetup(managedRootDir); err != nil {
		log.Warn().Err(err).Msg("failed to install managed shell setup")
	}
	managedOpenCodeConfigHome := filepath.Join(managedRootDir, "opencode-config-home")

	notifyScriptPath, memoryHookScriptPath := assets.notifyScriptPath, assets.memoryHookScriptPath
	if runtime.GOOS == "windows" {
		notifyScriptPath, memoryHookScriptPath = assets.notifyPowerShellScriptPath, assets.memoryHookPowerShellPath
	}

	if !config.IsDefaultHome() {
		// The agent configs (~/.claude/settings.json, ...) are one per user:
		// the default home's hooks serve every home, since the hook scripts
		// follow the terminal's environment to its daemon.
		log.Debug().Str("home", managedRootDir).Msg("agent hooks are installed by the default Yishan home only")
		return
	}
	if err := hooksetup.Ensure(hooksetup.Config{
		NotifyScriptPath:     notifyScriptPath,
		MemoryHookScriptPath: memoryHookScriptPath,
		XDGConfigHome:        managedOpenCodeConfigHome,
	}); err != nil {
		log.Warn().Err(err).Msg("failed to install agent hook setup")
	}
}

// RemoveManagedAgentRuntime removes managed hook entries from all agent configs.
func RemoveManagedAgentRuntime() error {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return fmt.Errorf("resolve home dir: %w", err)
	}
	var removeErr error
	if err := hooksetup.Remove(hooksetup.Config{
		HomeDir: homeDir,
	}); err != nil {
		removeErr = err
	}
	return removeErr
}
