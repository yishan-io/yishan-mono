package app

import (
	"context"
	"fmt"
	"os"
	"path/filepath"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/agent/claudesettings"
	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/platform/shellenv"
	"yishan/apps/cli/internal/sandbox"
	"yishan/apps/cli/internal/sandbox/netproxy"
	"yishan/apps/cli/internal/workspace"
)

// newSandbox keeps where agents write and which domains they reach, as the
// user's settings say.
func newSandbox(cfg Config, in infra, st stores, lc *lifecycle) *sandbox.Service {
	deps := sandbox.Deps{
		HooksDir: in.Git.HooksDir, SSHCommand: in.Git.SSHCommand, ContextLinkName: workspace.ContextLinkName(),
		OnBlocked: func(event sandbox.DomainsBlocked) {
			in.Events.Publish(eventbus.Event{Topic: eventbus.TopicSandboxDomainsBlocked, Payload: event})
		},
		OnWritesBlocked: func(event sandbox.WritesBlocked) {
			in.Events.Publish(eventbus.Event{Topic: eventbus.TopicSandboxWritesBlocked, Payload: event})
		},
	}
	if self, err := os.Executable(); err != nil {
		log.Warn().Err(err).Msg("sandbox: Git over SSH will not use the network proxy")
	} else {
		deps.ConnectCommand = []string{self, netproxy.ConnectCommandName}
	}
	if cfg.AgentHome != "" {
		deps.ShellDir = filepath.Join(cfg.AgentHome, "shells")
	}
	if st.Preferences != nil { // a nil store must not become a non-nil interface
		deps.Preferences = st.Preferences
	}
	if st.SandboxWrites != nil {
		deps.Store = st.SandboxWrites
	}
	if st.SandboxDomains != nil {
		deps.DomainStore = st.SandboxDomains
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
	return c.service.Prepare(ctx, sandbox.Launch{
		Owner: c.owner, WorkspacePath: c.workspacePath, Binary: binary, Args: args, ProgramName: "claude",
		// Sessions and settings, and the updates Claude Code installs itself.
		Folders: []string{
			configDir, filepath.Join(home, ".local/share/claude"), filepath.Join(home, ".local/state/claude"),
		},
		Prefixes:   []string{globalConfig}, // also its lock, backup and temporary files
		OwnSandbox: claudesettings.OwnSandboxEnabled(configDir, c.workspacePath),
		Env:        c.env,
		Domains:    claudesettings.OwnDomains(configDir, c.env),
		LimitArgs: func(limits sandbox.Limits) ([]string, error) {
			return claudesettings.LimitsArgs(limits.Writes, limits.Network)
		},
	})
}
