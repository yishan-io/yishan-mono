package env

import (
	"yishan/apps/cli/internal/agent/pi/home"
)

// Subprocess augments baseEnv — the login-shell merged + PATH
// enriched environment produced by agentcmd.Resolve — with
// PI_CODING_AGENT_DIR pointing at the managed pi agent dir. This mirrors
// agentmanager.Manager.Start so spawned pi subprocesses read the managed
// config/auth instead of the stale ~/.pi/agent default.
func Subprocess(baseEnv []string, daemonWSEndpoint string) ([]string, error) {
	env, err := home.WithManagedPi(baseEnv)
	if err != nil {
		return nil, err
	}
	return OverrideDaemonWSEndpoint(env, daemonWSEndpoint), nil
}
