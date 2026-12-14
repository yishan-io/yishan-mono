package sandbox

import (
	"context"
	"fmt"
	"os"
	"strings"

	"yishan/apps/cli/internal/sandbox/netproxy"
)

// noProxyHosts are reached directly: only this computer, which the limits
// leave open. The proxy knows the user's own NO_PROXY.
const noProxyHosts = "localhost,127.0.0.1,::1"

// openNetwork gives a chat or run its own access to the proxy. own are the
// domains its agent itself needs: always allowed, and never listed.
func (s *Service) openNetwork(owner Owner, own []string) (*netproxy.Client, error) {
	rules, err := normalizeRules(own)
	if err != nil {
		return nil, err
	}
	return s.proxy.Open(func(ctx context.Context, host string) (bool, error) {
		return s.checkDomain(ctx, owner, rules, host)
	})
}

// checkDomain decides about one connection of the owner and lists it. It
// reads the settings each time, so a domain the user allows works at once.
func (s *Service) checkDomain(ctx context.Context, owner Owner, own []string, host string) (bool, error) {
	policy, err := loadPolicy(ctx, s.deps.Preferences, owner.ProjectID)
	if err != nil {
		return false, err
	}
	if policy.network.mode == ModeOff {
		return true, nil
	}
	domain, err := normalizeDomain(host)
	if err != nil {
		return policy.network.mode == ModeRecord, nil //nolint:nilerr // no rule can name it, so it is only refused
	}
	if isThisComputer(domain) || domainAllowed(own, domain) {
		return true, nil
	}
	blocked := policy.network.mode == ModeEnforce && !domainAllowed(policy.network.domains, domain)
	s.domains.note(owner, domain, blocked)
	return !blocked, nil
}

// networkEnv is what points the programs of a launch at the proxy.
func (s *Service) networkEnv(ctx context.Context, launch Launch, client *netproxy.Client) ([]string, error) {
	address := client.URL()
	var env []string
	for _, key := range []string{"HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY"} {
		env = append(env, key+"="+address, strings.ToLower(key)+"="+address)
	}
	env = append(env, "NO_PROXY="+noProxyHosts, "no_proxy="+noProxyHosts,
		"NODE_USE_ENV_PROXY=1", // without it Node ignores the variables
		netproxy.URLVariable+"="+address)
	ssh, err := s.gitSSHCommand(ctx, launch)
	if err != nil {
		return nil, fmt.Errorf("prepare SSH for the network proxy: %w", err)
	}
	if ssh != "" {
		env = append(env, "GIT_SSH_COMMAND="+ssh)
	}
	return env, nil
}

// getenv reads a variable the launch's process would have.
func (l Launch) getenv(key string) string {
	if l.Env == nil {
		return os.Getenv(key)
	}
	for i := len(l.Env) - 1; i >= 0; i-- { // the last one counts
		if value, ok := strings.CutPrefix(l.Env[i], key+"="); ok {
			return value
		}
	}
	return ""
}
