package shellenv

import (
	"os"
	"strings"
)

// FreshUserPath is the PATH a tool started now should run with: the user's
// login shell PATH, read now (not from the daemon's long-lived login shell, so
// a change to the user's shell files is seen), then basePath, then the common
// user bin directories that exist. Duplicates keep their first place. Without a
// login shell PATH it is basePath with the common directories.
func FreshUserPath(basePath, shellCommand string) string {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		homeDir = ""
	}
	var parts []string
	if loginPath := readLoginShellPath(shellCommand, loginShellPathTimeout); loginPath != "" {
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
