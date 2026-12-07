package github

import (
	"net/url"
	"strconv"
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

// ParsePullRequestURL returns the repository ("owner/name") and number of a
// pull request URL (https://<host>/<owner>/<name>/pull/<number>, optionally
// followed by a tab such as /files), or ok=false for another shape.
func ParsePullRequestURL(pullRequestURL string) (nameWithOwner string, number int, ok bool) {
	parsed, err := url.Parse(strings.TrimSpace(pullRequestURL))
	if err != nil || parsed.Host == "" {
		return "", 0, false
	}
	segments := strings.Split(strings.Trim(parsed.Path, "/"), "/")
	if len(segments) < 4 || segments[0] == "" || segments[1] == "" || segments[2] != "pull" {
		return "", 0, false
	}
	number, err = strconv.Atoi(segments[3])
	if err != nil || number <= 0 {
		return "", 0, false
	}
	return segments[0] + "/" + segments[1], number, true
}
