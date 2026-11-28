package host

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// encodeCWD maps a cwd to its session subdirectory name with the same
// `--<path>--` encoding PiG uses for its default session directory: resolve to
// an absolute path, drop one leading separator, replace / \ and : with -.
func encodeCWD(cwd string) string {
	resolved, err := filepath.Abs(strings.TrimSpace(cwd))
	if err != nil {
		resolved = filepath.Clean(cwd)
	}
	normalized := filepath.ToSlash(resolved)
	normalized = strings.TrimPrefix(normalized, "/")
	normalized = strings.NewReplacer("/", "-", `\`, "-", ":", "-").Replace(normalized)
	return "--" + normalized + "--"
}

// findSessionFile returns the transcript for sessionID in dir, or "" when the
// session has none yet. PiG names transcripts `<timestamp>_<id>.jsonl`.
func findSessionFile(dir string, sessionID string) (string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return "", nil
		}
		return "", fmt.Errorf("read session dir %q: %w", dir, err)
	}
	suffix := "_" + sessionID + ".jsonl"
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), suffix) {
			return filepath.Join(dir, entry.Name()), nil
		}
	}
	return "", nil
}
