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

// RemoteRepository returns "owner/name" from a remote URL in URL or scp-like
// form, without a trailing ".git". It returns "" when it cannot tell.
func RemoteRepository(remoteURL string) string {
	path := ""
	if strings.Contains(remoteURL, "://") {
		parsed, err := url.Parse(remoteURL)
		if err != nil {
			return ""
		}
		path = parsed.Path
	} else if withoutUser, ok := strings.CutPrefix(remoteURL, "git@"); ok {
		_, path, _ = strings.Cut(withoutUser, ":")
	}
	segments := strings.Split(strings.Trim(strings.TrimSuffix(path, ".git"), "/"), "/")
	if len(segments) < 2 || segments[len(segments)-2] == "" || segments[len(segments)-1] == "" {
		return ""
	}
	return segments[len(segments)-2] + "/" + segments[len(segments)-1]
}
