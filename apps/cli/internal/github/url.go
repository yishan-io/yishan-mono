package github

import (
	"net/url"
	"strings"
)

// NameWithOwnerFromURL returns the "owner/name" of the repository a pull
// request URL (https://<host>/<owner>/<name>/pull/<number>) belongs to, or ""
// when the URL has another shape.
func NameWithOwnerFromURL(pullRequestURL string) string {
	parsed, err := url.Parse(pullRequestURL)
	if err != nil || parsed.Host == "" {
		return ""
	}
	segments := strings.Split(strings.Trim(parsed.Path, "/"), "/")
	if len(segments) != 4 || segments[0] == "" || segments[1] == "" || segments[2] != "pull" {
		return ""
	}
	return segments[0] + "/" + segments[1]
}
