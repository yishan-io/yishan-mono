package contextlink

import (
	"os"
	"path/filepath"
	"strings"
	"yishan/apps/cli/internal/git"
)

// EnsureGitExclude appends pattern to the repository's info/exclude so the
// entry stays local (not committed via .gitignore). Linked worktrees share the
// exclude file of their common Git directory. It is idempotent and does
// nothing outside a Git working tree.
func EnsureGitExclude(worktreePath string, pattern string) {
	layout, ok := git.ResolveLayout(worktreePath)
	if !ok {
		return
	}
	appendExcludePattern(layout.ExcludeFile(), pattern)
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
