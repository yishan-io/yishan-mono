package github

import (
	"regexp"
	"strings"
)

// pullRequestURLPattern matches pull request URLs in command output.
var pullRequestURLPattern = regexp.MustCompile(`https://[^\s/"']+/[^\s/"']+/[^\s/"']+/pull/[0-9]+`)

// CreatedPullRequestURLs returns the pull request URLs a shell command
// printed when it ran `gh pr create`: gh prints the new pull request's URL,
// or the existing one's when the branch already has one. Other commands, and
// text that only mentions a pull request, give none.
func CreatedPullRequestURLs(command string, output string) []string {
	if !strings.Contains(command, "gh pr create") {
		return nil
	}
	urls := make([]string, 0, 1)
	for _, found := range pullRequestURLPattern.FindAllString(output, -1) {
		if _, _, ok := ParsePullRequestURL(found); ok && !containsString(urls, found) {
			urls = append(urls, found)
		}
	}
	return urls
}

func containsString(values []string, value string) bool {
	for _, existing := range values {
		if existing == value {
			return true
		}
	}
	return false
}
