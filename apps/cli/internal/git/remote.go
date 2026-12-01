package git

import (
	"net/url"
	"strings"
)

// RemoteHost returns the host of a remote URL in URL form
// (https://host/owner/repo, ssh://git@host/...) or scp-like form
// (git@host:owner/repo). It returns "" when it cannot tell.
func RemoteHost(remoteURL string) string {
	if remoteURL == "" {
		return ""
	}
	if strings.Contains(remoteURL, "://") {
		parsed, err := url.Parse(remoteURL)
		if err == nil {
			return parsed.Hostname()
		}
	}
	if withoutUser, ok := strings.CutPrefix(remoteURL, "git@"); ok {
		host, _, ok := strings.Cut(withoutUser, ":")
		if ok {
			return host
		}
	}
	return ""
}
