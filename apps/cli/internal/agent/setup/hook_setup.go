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
	managedRootDir, err := resolveManagedHookRootDir()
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

	notifyScriptPath := assets.notifyScriptPath
	if runtime.GOOS == "windows" {
		notifyScriptPath = assets.notifyPowerShellScriptPath
	}

	if err := hooksetup.EnsureAgentHookSetup(hooksetup.AgentHookSetupConfig{
		NotifyScriptPath: notifyScriptPath,
		XDGConfigHome:    managedOpenCodeConfigHome,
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
	if err := hooksetup.RemoveAgentHookSetup(hooksetup.AgentHookSetupConfig{
		HomeDir: homeDir,
	}); err != nil {
		removeErr = err
	}
	return removeErr
}

func resolveManagedHookRootDir() (string, error) {
	return config.HomeDir()
}
