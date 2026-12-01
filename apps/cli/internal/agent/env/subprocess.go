package env

import (
	"yishan/apps/cli/internal/agent/pi/home"
)

const PiAgentDirEnvKey = home.PiAgentDirEnvKey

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
func WithManagedPi(baseEnv []string) ([]string, error) { return home.WithManagedPi(baseEnv) }
