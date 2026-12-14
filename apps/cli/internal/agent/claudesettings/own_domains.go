package claudesettings

import (
	"net/url"
	"path/filepath"

	"yishan/apps/cli/internal/platform/shellenv"
)

// ownDomains are what Claude Code itself reaches: the model, the sign-in, its
// updates and connectors, and its own telemetry.
var ownDomains = []string{
	"anthropic.com", "*.anthropic.com", "claude.com", "*.claude.com", "claude.ai", "*.claude.ai",
	"http-intake.logs.us5.datadoghq.com",
}

const baseURLVariable = "ANTHROPIC_BASE_URL"

// OwnDomains returns the domains Claude Code cannot work without, with the
// gateway that a process with env uses for the model. The settings of a
// project do not count: an agent can write them.
func OwnDomains(configDir string, env []string) []string {
	gateways := []string{shellenv.ValueOrDefault(env, baseURLVariable, "")}
	for _, path := range []string{managedSettingsFile(), filepath.Join(configDir, "settings.json")} {
		gateway, _ := readSettings(path).Env[baseURLVariable].(string)
		gateways = append(gateways, gateway)
	}
	domains := append([]string{}, ownDomains...)
	for _, gateway := range gateways {
		if parsed, err := url.Parse(gateway); err == nil && parsed.Hostname() != "" {
			domains = append(domains, parsed.Hostname())
		}
	}
	return domains
}
