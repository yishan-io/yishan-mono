package contextlink

import (
	"os"
	"path/filepath"
	"strings"
)

// EnsureGitExclude appends pattern to the repository's .git/info/exclude so
// the entry stays local (not committed via .gitignore). It resolves the common
// git directory for both regular repos and worktrees, and is idempotent.
func EnsureGitExclude(worktreePath string, pattern string) {
	gitEntry := filepath.Join(worktreePath, ".git")

	info, err := os.Lstat(gitEntry)
	if err != nil {
		return
	}

	var commonDir string
	if info.Mode().IsRegular() {
		content, err := os.ReadFile(gitEntry)
		if err != nil {
			return
		}
		line := strings.TrimSpace(string(content))
		gitDirPath, ok := strings.CutPrefix(line, "gitdir: ")
		if !ok {
			return
		}
		commonDir = filepath.Clean(filepath.Join(gitDirPath, "..", ".."))
	} else if info.IsDir() {
		commonDir = gitEntry
	} else {
		return
	}

	appendExcludePattern(filepath.Join(commonDir, "info", "exclude"), pattern)
}

// appendExcludePattern appends a single pattern line to the exclude file if it
// is not already present. The file and its parent directory are created on
// demand.
func appendExcludePattern(excludePath string, pattern string) {
	content, err := os.ReadFile(excludePath)
	if err != nil && !os.IsNotExist(err) {
		return
	}

	for line := range strings.SplitSeq(string(content), "\n") {
		if strings.TrimSpace(line) == pattern {
			return
		}
	}

	if err := os.MkdirAll(filepath.Dir(excludePath), 0o755); err != nil {
		return
	}

	f, err := os.OpenFile(excludePath, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o644)
	if err != nil {
		return
	}
	defer f.Close()

	line := pattern + "\n"
	if len(content) > 0 && content[len(content)-1] != '\n' {
		line = "\n" + line
	}

	_, _ = f.WriteString(line) // best-effort, like the early returns above
}
