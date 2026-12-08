package app

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync/atomic"
	"time"

	agentcommand "yishan/apps/cli/internal/agent/command"
	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/shellenv"
	"yishan/apps/cli/internal/subscriptionusage"
	"yishan/apps/cli/internal/subscriptionusage/claude"
	"yishan/apps/cli/internal/subscriptionusage/codex"
)

// claudeBinary is Claude Code's command name.
const claudeBinary = "claude"

// subscriptionAgent is the Yishan agent whose ChatGPT sign-in reads Codex
// usage. Subscription usage is built before the agent, whose responses it
// observes, so the agent is set once it exists; nil while it is off.
type subscriptionAgent struct {
	agent atomic.Pointer[nativeagent.Agent]
}

// codexSignIn is codex.Auth over the agent's sign-in.
func (a *subscriptionAgent) codexSignIn(ctx context.Context) (string, string, error) {
	agent := a.agent.Load()
	if agent == nil {
		return "", "", codex.ErrNotSignedIn
	}
	token, accountID, err := agent.Providers().CodexSignIn(ctx)
	if errors.Is(err, provider.ErrNoSubscription) {
		return "", "", codex.ErrNotSignedIn
	}
	return token, accountID, err
}

// newSubscriptionUsage builds subscription usage and runs its background
// checks with the daemon. Polls run only when cfg allows them.
func newSubscriptionUsage(cfg Config, in infra, lc *lifecycle) (*subscriptionusage.Service, *subscriptionAgent) {
	agent := &subscriptionAgent{}
	deps := subscriptionusage.Deps{Events: in.Events}
	if cfg.CacheDir != "" {
		deps.StatePath = filepath.Join(cfg.CacheDir, subscriptionusage.StateFileName)
	}
	if cfg.RunDir != "" {
		deps.Feeds = []subscriptionusage.Feed{claude.NewFeed(filepath.Join(cfg.RunDir, claude.StatusLineFileName))}
	}
	if cfg.SubscriptionUsagePolling {
		deps.Pollers = map[subscriptionusage.Family]subscriptionusage.Poller{
			subscriptionusage.FamilyAnthropic: claude.NewUsagePoller(realClaude),
			subscriptionusage.FamilyOpenAI:    codex.NewUsagePoller(agent.codexSignIn),
		}
	}
	usage := subscriptionusage.NewService(deps)
	lc.OnStart("subscription usage", func() error { usage.Start(); return nil })
	lc.OnStop(usage.Close)
	return usage, agent
}

// realClaude finds Claude Code itself, skipping Yishan's claude wrapper,
// whose launch and stop events a usage poll must not send.
func realClaude() (string, []string, bool) {
	env := agentcommand.LoginEnv()
	var wrapperDirs []string
	if home, err := config.HomeDir(); err == nil {
		wrapperDirs = append(wrapperDirs, filepath.Join(home, "bin"))
	}
	if userHome, err := os.UserHomeDir(); err == nil { // the default home's wrappers, under a dev profile
		wrapperDirs = append(wrapperDirs, filepath.Join(userHome, config.DirName, "bin"))
	}
	binary, ok := shellenv.FindExecutable(claudeBinary, env, wrapperDirs...)
	return binary, env, ok
}

// recordResponseHeaders records the Codex windows a Yishan agent model
// response's headers carry; other responses are ignored.
func recordResponseHeaders(usage *subscriptionusage.Service) func(headers map[string]string) {
	return func(headers map[string]string) {
		if reading, ok := codex.ParseResponseHeaders(headers, time.Now()); ok {
			usage.Record(reading)
		}
	}
}
