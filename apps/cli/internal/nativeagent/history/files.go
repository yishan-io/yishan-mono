// Package history is the Yishan agent's stored session transcripts: one
// directory per cwd under a root, each transcript a PiG session file. A
// subagent's transcript lives under its parent's, in
// <parent's cwd dir>/<parent id>/subagents, and a scheduled job's run in
// <cwd dir>/scheduled, so listing a cwd's sessions or finding one by id
// returns neither.
package history

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// subagentsDir holds a parent session's subagent transcripts.
const subagentsDir = "subagents"

// scheduledDir holds the transcripts of a cwd's scheduled job runs.
const scheduledDir = "scheduled"

// Store is the transcripts under Root.
type Store struct{ Root string }

// DirFor returns the directory holding cwd's session transcripts.
func (s Store) DirFor(cwd string) string { return filepath.Join(s.Root, encodeCWD(cwd)) }

// FindTranscript returns sessionID's transcript in cwd's directory, or "" when
// the session has none yet.
func (s Store) FindTranscript(cwd, sessionID string) (string, error) {
	return findSessionFile(s.DirFor(cwd), sessionID)
}

// ChildDir returns the directory holding the subagent transcripts of the
// session parentID, which runs in parentCWD.
func (s Store) ChildDir(parentCWD, parentID string) string {
	return filepath.Join(s.DirFor(parentCWD), parentID, subagentsDir)
}

// FindChild returns the subagent childID's transcript, or "" when it has none
// yet.
func (s Store) FindChild(parentCWD, parentID, childID string) (string, error) {
	return findSessionFile(s.ChildDir(parentCWD, parentID), childID)
}

// ScheduledDir returns the directory holding the transcripts of the scheduled
// job runs in cwd.
func (s Store) ScheduledDir(cwd string) string { return filepath.Join(s.DirFor(cwd), scheduledDir) }

// FindScheduled returns the scheduled run sessionID's transcript, or "" when
// it has none yet.
func (s Store) FindScheduled(cwd, sessionID string) (string, error) {
	return findSessionFile(s.ScheduledDir(cwd), sessionID)
}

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

// FindByID returns sessionID's transcript in any cwd's directory, or "" when
// the session has none.
func (s Store) FindByID(sessionID string) (string, error) {
	if sessionID == "" || strings.ContainsAny(sessionID, `/\*?[`) {
		return "", fmt.Errorf("invalid session id %q", sessionID)
	}
	matches, err := filepath.Glob(filepath.Join(s.Root, "*", "*_"+sessionID+".jsonl"))
	if err != nil {
		return "", fmt.Errorf("find session %s: %w", sessionID, err)
	}
	if len(matches) == 0 {
		return "", nil
	}
	return matches[0], nil
}
