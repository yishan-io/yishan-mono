package shellenv

import (
	"os"
	"strings"
)

// UserPath is the PATH a tool should run with: loginPath, the PATH of the
// user's login shell (see ReadLoginShellEnv), then basePath, then the common
// user bin directories that exist. Duplicates keep their first place.
func UserPath(basePath, loginPath string) string {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		homeDir = ""
	}
	var parts []string
	if loginPath != "" {
		parts = append(parts, normalizePathValue(loginPath, homeDir))
	}
	parts = append(parts, normalizePathValue(basePath, homeDir))
	env := []string{"PATH=" + dedupePath(strings.Join(parts, string(os.PathListSeparator)))}
	return ValueOrDefault(EnsurePathHasExistingDirectories(env, CommonUserBinDirectories()), "PATH", "")
}

// dedupePath drops empty and repeated entries, keeping each one's first place.
func dedupePath(pathValue string) string {
	seen := map[string]bool{}
	var kept []string
	for dir := range strings.SplitSeq(pathValue, string(os.PathListSeparator)) {
		if dir == "" || seen[dir] {
			continue
		}
		seen[dir] = true
		kept = append(kept, dir)
	}
	return strings.Join(kept, string(os.PathListSeparator))
}
