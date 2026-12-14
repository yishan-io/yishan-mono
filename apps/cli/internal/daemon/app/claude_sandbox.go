package app

import (
	"context"
	"fmt"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/agent/claudesettings"
	"yishan/apps/cli/internal/platform/shellenv"
	"yishan/apps/cli/internal/sandbox"
	"yishan/apps/cli/internal/workspace"
)

// newSandbox keeps where agents write, as the user's settings say.
func newSandbox(cfg Config, in infra, st stores, lc *lifecycle) *sandbox.Service {
	deps := sandbox.Deps{HooksDir: in.Git.HooksDir, ContextLinkName: workspace.ContextLinkName()}
	if cfg.AgentHome != "" {
		deps.ShellDir = filepath.Join(cfg.AgentHome, "shells")
	}
	if st.Preferences != nil { // a nil store must not become a non-nil interface
		deps.Preferences = st.Preferences
	}
	if st.SandboxWrites != nil {
		deps.Store = st.SandboxWrites
	}
	service := sandbox.NewService(deps)
	lc.OnStop(service.Close)
	return service
}

// claudeSandbox starts one chat's or run's Claude Code in the sandbox.
type claudeSandbox struct {
	service       *sandbox.Service
	owner         sandbox.Owner
	workspacePath string
	env           []string
}

func (c claudeSandbox) prepare(ctx context.Context, binary string, args []string) (sandbox.Command, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return sandbox.Command{}, fmt.Errorf("find the home folder: %w", err)
	}
	configDir := filepath.Join(home, ".claude")
	globalConfig := filepath.Join(home, ".claude.json")
	if custom := shellenv.ValueOrDefault(c.env, "CLAUDE_CONFIG_DIR", ""); custom != "" {
		configDir, globalConfig = custom, filepath.Join(custom, ".claude.json")
	}
	enforceArgs, err := claudesettings.WriteLimitsArgs()
	if err != nil {
		return sandbox.Command{}, err
	}
	return c.service.Prepare(ctx, sandbox.Launch{
		Owner: c.owner, WorkspacePath: c.workspacePath, Binary: binary, Args: args, ProgramName: "claude",
		// Sessions and settings, and the updates Claude Code installs itself.
		Folders: []string{
			configDir, filepath.Join(home, ".local/share/claude"), filepath.Join(home, ".local/state/claude"),
		},
		Prefixes:   []string{globalConfig}, // also its lock, backup and temporary files
		OwnSandbox: claudesettings.OwnSandboxEnabled(configDir, c.workspacePath),
		RecordArgs: claudesettings.DisableOwnSandboxArgs, EnforceArgs: enforceArgs,
	})
}
