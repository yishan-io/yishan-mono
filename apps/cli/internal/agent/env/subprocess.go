package env

import (
	"fmt"
	"strings"

	"yishan/apps/cli/internal/agent/pi/home"
)

const PiAgentDirEnvKey = "PI_CODING_AGENT_DIR"

// BuildAgentSubprocessEnv augments baseEnv — the login-shell merged + PATH
// enriched environment produced by agentcmd.ResolveCommand — with
// PI_CODING_AGENT_DIR pointing at the managed pi agent dir. This mirrors
// agentmanager.Manager.Start so spawned pi subprocesses read the managed
// config/auth instead of the stale ~/.pi/agent default.
func BuildAgentSubprocessEnv(baseEnv []string, daemonWSEndpoint string) ([]string, error) {
	env, err := WithManagedPi(baseEnv)
	if err != nil {
		return nil, err
	}
	return OverrideDaemonWSEndpointEnv(env, daemonWSEndpoint), nil
}

// WithManagedPi replaces inherited Pi home entries with the managed path.
func WithManagedPi(baseEnv []string) ([]string, error) {
	piAgentDir, err := home.ManagedPiAgentDir()
	if err != nil {
		return nil, fmt.Errorf("resolve managed pi agent dir: %w", err)
	}
	// Drop any inherited PI_CODING_AGENT_DIR so the managed value wins
	// regardless of how the platform resolves duplicate env keys.
	filtered := baseEnv[:0:0]
	for _, entry := range baseEnv {
		if strings.HasPrefix(entry, PiAgentDirEnvKey+"=") {
			continue
		}
		filtered = append(filtered, entry)
	}
	return append(filtered, PiAgentDirEnvKey+"="+piAgentDir), nil
}
