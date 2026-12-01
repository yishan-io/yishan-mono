package github

import (
	"strings"

	"yishan/apps/cli/internal/apperror"
)

// ErrUnsupportedRepository reports a repository that gh cannot map to GitHub:
// it has no remote, or none of its remotes points to a GitHub host.
var ErrUnsupportedRepository = apperror.NewSentinel(apperror.ToolUnavailable, "repository has no GitHub remote")

// IsHost reports whether a remote host is GitHub: github.com or a GitHub
// Enterprise host whose name contains "github".
func IsHost(host string) bool {
	host = strings.ToLower(host)
	return host == "github.com" || strings.Contains(host, "github")
}

// unsupportedRepositoryOutputs are lowercase fragments of the gh messages for
// a repository without a usable GitHub remote.
var unsupportedRepositoryOutputs = []string{
	"none of the git remotes configured for this repository point to a known github host",
	"no git remote",
	"no remotes",
}

// isUnsupportedRepositoryOutput recognizes the gh messages for a repository
// without a usable GitHub remote.
func isUnsupportedRepositoryOutput(output string) bool {
	message := strings.ToLower(output)
	for _, fragment := range unsupportedRepositoryOutputs {
		if strings.Contains(message, fragment) {
			return true
		}
	}
	return false
}
