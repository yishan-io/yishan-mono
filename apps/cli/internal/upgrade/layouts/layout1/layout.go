package layout1

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade/layouts"
)

// The state and lock files a daemon of an older layout kept in its profile.
const (
	legacyDaemonStateName = "daemon.state.json"
	legacyDaemonLockName  = "daemon.lock"
)

// legacyAccountsDirName is the per-account layer of older layouts:
// accounts/<userId>/ held the data of the signed-in account.
const legacyAccountsDirName = "accounts"

// legacyMemoryDirName is the 0.27 user memory directory at the home root. It
// holds PERSONA.md; the 0.28 memory directory holds memory.db instead.
const legacyMemoryDirName = "memory"

// legacyDataEntries are the data files of an account directory, or of the
// home root when no account was signed in. The database moves together with
// its -wal and -shm files.
var legacyDataEntries = [][]string{
	{"yishan.db", "yishan.db-wal", "yishan.db-shm"},
	{"memory"},
	{"task-templates.json"},
	{"browser-history.jsonl"},
}

// newLayoutDirs are the directories of layout 1 that older layouts do not
// have. A restore sets aside the ones the upgrade created.
var newLayoutDirs = []string{config.DataDirName, config.CloudDirName, config.RunDirName, config.CacheDirName}

// legacyProfileDir returns profiles/default/ of a Yishan home: before 0.28 the
// default profile kept its credential, daemon files, logs and accounts there.
func legacyProfileDir(home string) string {
	return filepath.Join(home, "profiles", "default")
}

// legacySourceDirs are the directories an older layout keeps its entries in.
func legacySourceDirs(home string) []string {
	return []string{legacyProfileDir(home), home}
}

// Move is one group of entries that moves together, as absolute paths
// index-aligned between From and To.
type Move struct {
	From []string
	To   []string
}

// planLayout lists the entry groups of the older layouts that belong
// somewhere else in layout 1. Several accounts are an error: which one to
// keep is the user's call.
func planLayout(home string) ([]Move, error) {
	var moves []Move
	for _, source := range legacySourceDirs(home) {
		sourceMoves, err := sourceLayoutMoves(source, home)
		if err != nil {
			return nil, err
		}
		moves = append(moves, sourceMoves...)
	}
	return moves, nil
}

func sourceLayoutMoves(source, home string) ([]Move, error) {
	if !layouts.Exists(source) {
		return nil, nil
	}
	moves := []Move{
		single(source, home, config.CredentialFileName, filepath.Join(config.CloudDirName, config.CredentialFileName)),
		single(source, home, "token-usage-model-pricing.json",
			filepath.Join(config.CacheDirName, "token-usage-model-pricing.json")),
	}
	if filepath.Clean(source) != filepath.Clean(home) {
		moves = append(moves,
			single(source, home, "daemon.id", "daemon.id"),
			single(source, home, "daemon.settings.json", "daemon.settings.json"),
			single(source, home, config.LogDirName, config.LogDirName))
	}
	accountDir, err := legacyAccountDir(source)
	if err != nil {
		return nil, err
	}
	// The account's data goes first: when the root has data too, it is older.
	if accountDir != "" {
		moves = append(moves, dataMoves(filepath.Join(source, accountDir), home)...)
	}
	moves = append(moves, dataMoves(source, home)...)
	return existingMoves(moves), nil
}

// legacyAccountDir returns accounts/<userId> relative to source, "" when
// there is no account directory, and an error when there are several.
func legacyAccountDir(source string) (string, error) {
	entries, err := os.ReadDir(filepath.Join(source, legacyAccountsDirName))
	if errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read accounts dir: %w", err)
	}
	var dirs []string
	for _, entry := range entries {
		if entry.IsDir() {
			dirs = append(dirs, entry.Name())
		}
	}
	switch len(dirs) {
	case 0:
		return "", nil
	case 1:
		return filepath.Join(legacyAccountsDirName, dirs[0]), nil
	default:
		return "", fmt.Errorf(
			"%s holds %d accounts: move the data of the one to keep into %s, then try again",
			filepath.Join(source, legacyAccountsDirName), len(dirs), config.DataDirName)
	}
}

func dataMoves(base, home string) []Move {
	moves := make([]Move, 0, len(legacyDataEntries))
	for _, group := range legacyDataEntries {
		move := Move{}
		for _, name := range group {
			move.From = append(move.From, filepath.Join(base, name))
			move.To = append(move.To, filepath.Join(home, config.DataDirName, name))
		}
		moves = append(moves, move)
	}
	return moves
}

func single(source, home, from, to string) Move {
	return Move{From: []string{filepath.Join(source, from)}, To: []string{filepath.Join(home, to)}}
}

// existingMoves keeps the moves whose first source entry exists. A memory
// directory moves only when it holds the 0.28 memory index: a 0.27 memory
// directory is converted into entries instead.
func existingMoves(moves []Move) []Move {
	var kept []Move
	for _, move := range moves {
		first := move.From[0]
		if !layouts.Exists(first) {
			continue
		}
		if filepath.Base(first) == legacyMemoryDirName && !layouts.Exists(filepath.Join(first, "memory.db")) {
			continue
		}
		kept = append(kept, move)
	}
	return kept
}

// legacyMemoryDir returns the 0.27 user memory directory of home, or "".
func legacyMemoryDir(home string) string {
	dir := filepath.Join(home, legacyMemoryDirName)
	if !layouts.Exists(dir) || layouts.Exists(filepath.Join(dir, "memory.db")) {
		return ""
	}
	return dir
}

// applyLayout moves the planned groups. A group whose first target exists
// stays where it is, and the report says so: a database never moves apart
// from its -wal and -shm files.
func applyLayout(home string, moves []Move, report layouts.Report) error {
	for _, move := range moves {
		if layouts.Exists(move.To[0]) {
			report.Warn("not moved, the target exists: %s -> %s", move.From[0], move.To[0])
			continue
		}
		for i := range move.From {
			if err := moveEntry(move.From[i], move.To[i], report); err != nil {
				return err
			}
		}
	}
	for _, source := range legacySourceDirs(home) {
		if err := removeLegacyRuntimeFiles(source); err != nil {
			return err
		}
		removeEmptyAccountDirs(source)
	}
	removeIfEmpty(legacyProfileDir(home))
	removeIfEmpty(filepath.Dir(legacyProfileDir(home)))
	return nil
}

func moveEntry(from, to string, report layouts.Report) error {
	if layouts.Exists(to) {
		report.Warn("not moved, the target exists: %s -> %s", from, to)
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(to), 0o700); err != nil {
		return fmt.Errorf("create %s: %w", filepath.Dir(to), err)
	}
	if err := os.Rename(from, to); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return nil // a -wal or -shm file that is not there
		}
		return fmt.Errorf("move %s to %s: %w", from, to, err)
	}
	report.Done("moved %s -> %s", from, to)
	return nil
}

// removeLegacyRuntimeFiles removes the state and lock files of a stopped
// daemon of an older layout; layout 1 keeps them in the run directory.
func removeLegacyRuntimeFiles(source string) error {
	for _, name := range []string{legacyDaemonStateName, legacyDaemonLockName} {
		path := filepath.Join(source, name)
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("remove %s: %w", path, err)
		}
	}
	return nil
}

// removeEmptyAccountDirs removes accounts/<userId>/ and accounts/ once they
// are empty. Leftovers, such as old database backups, keep them in place.
func removeEmptyAccountDirs(source string) {
	accountsDir := filepath.Join(source, legacyAccountsDirName)
	entries, _ := os.ReadDir(accountsDir) // a missing dir has nothing to remove
	for _, entry := range entries {
		removeIfEmpty(filepath.Join(accountsDir, entry.Name()))
	}
	removeIfEmpty(accountsDir)
}

// removeIfEmpty removes dir when it is an empty directory; os.Remove refuses
// a directory that still has entries.
func removeIfEmpty(dir string) {
	_ = os.Remove(dir) // a non-empty or missing dir stays as it is
}
