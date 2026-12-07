package shellenv

// proxyEnvKeys are the variables gh, git, curl and Go's HTTP clients take a
// proxy from, in both spellings: curl, and so git, reads only the lower-case
// http_proxy.
var proxyEnvKeys = []string{
	"HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy",
	"ALL_PROXY", "all_proxy", "NO_PROXY", "no_proxy",
}

// ProxyEnv returns the proxy settings env sets, by variable; empty ones are
// left out.
func ProxyEnv(env []string) map[string]string {
	settings := map[string]string{}
	for _, key := range proxyEnvKeys {
		if value, ok := lookup(env, key); ok && value != "" {
			settings[key] = value
		}
	}
	return settings
}
