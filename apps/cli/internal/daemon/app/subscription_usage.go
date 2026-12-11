package app

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"github.com/rs/zerolog/log"
	"yishan/apps/cli/internal/agent/claudestream"
	agentcommand "yishan/apps/cli/internal/agent/command"

	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/ext/providerobserver"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/shellenv"
	"yishan/apps/cli/internal/subscriptionusage"
	"yishan/apps/cli/internal/subscriptionusage/claude"
	"yishan/apps/cli/internal/subscriptionusage/codex"
	"yishan/apps/cli/internal/subscriptionusage/deepseek"
)

// claudeBinary is Claude Code's command name.
const claudeBinary = "claude"

// subscriptionAgent is the Yishan agent whose ChatGPT sign-in reads Codex
// usage and whose DeepSeek key reads the DeepSeek balance. Subscription usage
// is built before the agent, whose responses it observes, so the agent is set
// once it exists; nil while it is off.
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

// deepSeekKey is deepseek.Key over the agent's stored DeepSeek key.
func (a *subscriptionAgent) deepSeekKey(ctx context.Context) (string, error) {
	agent := a.agent.Load()
	if agent == nil {
		return "", deepseek.ErrNoKey
	}
	key, err := agent.Providers().DeepSeekKey(ctx)
	if errors.Is(err, provider.ErrNoAPIKey) {
		return "", deepseek.ErrNoKey
	}
	return key, err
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
			subscriptionusage.FamilyDeepSeek:  deepseek.NewBalancePoller(agent.deepSeekKey),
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

// observeClaudeChats reads the Claude usage from the Claude Code chats as their
// turns end; a chat draws no status line for the feed to read. It is nil
// without subscription usage.
func observeClaudeChats(usage *subscriptionusage.Service, lc *lifecycle) func(*claudestream.Session) {
	if usage == nil {
		return nil
	}
	chats := claude.NewChatUsage(usage)
	lc.OnStop(chats.Close)
	return func(session *claudestream.Session) { chats.TurnEnded(session.AccountUsage) }
}

// observeCodexUsage records the Codex windows a Yishan agent reply carries:
// in its response headers over HTTP, or in a codex.rate_limits event over the
// WebSocket. Other replies and events are ignored.
func observeCodexUsage(usage *subscriptionusage.Service) providerobserver.Observer {
	var logged sync.Once
	return providerobserver.Observer{
		Headers: func(headers map[string]string) {
			if reading, ok := codex.ParseResponseHeaders(headers, time.Now()); ok {
				usage.Record(reading)
			}
		},
		StreamEvent: func(data any) {
			if !codex.IsRateLimitsEvent(data) {
				return
			}
			reading, ok := codex.ParseStreamEvent(data, time.Now())
			// The event's form is not documented: show the first one, so a
			// change in it can be told from a plan without limits.
			logged.Do(func() { log.Info().Interface("event", data).Bool("read", ok).Msg("Codex rate limits event") })
			if ok {
				usage.Record(reading)
			}
		},
	}
}
