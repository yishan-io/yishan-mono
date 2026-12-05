package daemonctl

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"github.com/rs/zerolog/log"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/platform/config"
)

// legacyStopTimeout bounds the wait for a daemon of an older layout to exit.
const legacyStopTimeout = 10 * time.Second

// legacyAccountsDirName is the per-account layer of older layouts:
// accounts/<userId>/ held the data of the signed-in account.
const legacyAccountsDirName = "accounts"

// legacyDataEntries are the data files of an account directory, or of the
// home root when no account was signed in. The database moves together with
// its -wal and -shm files.
var legacyDataEntries = [][]string{
	{"yishan.db", "yishan.db-wal", "yishan.db-shm"},
	{"memory"},
	{"task-templates.json"},
	{"browser-history.jsonl"},
}

// LegacyProfileDir returns profiles/default/ of a Yishan home: before 0.28 the
// default profile kept its credential, daemon files, logs and accounts there.
func LegacyProfileDir(yishanHome string) string {
	return filepath.Join(yishanHome, "profiles", "default")
}

// MigrateHomeLayout moves an older layout of the Yishan home into the current
// one and reports whether it moved anything. It reads two older layouts: the
// pre-0.28 profiles/default/, and a home root that holds credential.yaml and
// accounts/<userId>/. It first stops a daemon still running from the older
// layout. An entry whose target exists stays where it is, and a warning names
// it. Several accounts are an error: which one to keep is the user's call.
func MigrateHomeLayout(yishanHome string) (bool, error) {
	moved := false
	for _, source := range []string{LegacyProfileDir(yishanHome), yishanHome} {
		sourceMoved, err := migrateLayoutFrom(source, yishanHome)
		if err != nil {
			return moved, err
		}
		moved = moved || sourceMoved
	}
	removeIfEmpty(LegacyProfileDir(yishanHome))
	removeIfEmpty(filepath.Dir(LegacyProfileDir(yishanHome)))
	return moved, nil
}

// layoutMove is one group of entries to move: paths relative to the source
// and to the Yishan home, index-aligned.
type layoutMove struct {
	from []string
	to   []string
}

func migrateLayoutFrom(source, yishanHome string) (bool, error) {
	moves, err := legacyLayoutMoves(source, yishanHome)
	if err != nil || len(moves) == 0 {
		return false, err
	}
	if err := stopLegacyDaemon(source); err != nil {
		return false, err
	}
	if err := removeLegacyRuntimeFiles(source); err != nil {
		return false, err
	}
	moved := false
	for _, move := range moves {
		groupMoved, err := moveLegacyGroup(source, yishanHome, move)
		if err != nil {
			return moved, err
		}
		moved = moved || groupMoved
	}
	removeEmptyAccountDirs(source)
	return moved, nil
}

// legacyLayoutMoves lists the entry groups of source that belong somewhere
// else in the current layout.
func legacyLayoutMoves(source, yishanHome string) ([]layoutMove, error) {
	if !exists(source) {
		return nil, nil
	}
	moves := []layoutMove{
		single(config.CredentialFileName, filepath.Join(config.CloudDirName, config.CredentialFileName)),
		single("token-usage-model-pricing.json", filepath.Join(config.CacheDirName, "token-usage-model-pricing.json")),
	}
	if filepath.Clean(source) != filepath.Clean(yishanHome) {
		moves = append(moves,
			single("daemon.id", "daemon.id"),
			single("daemon.settings.json", "daemon.settings.json"),
			single(config.LogDirName, config.LogDirName))
	}
	accountDir, err := legacyAccountDir(source)
	if err != nil {
		return nil, err
	}
	// The account's data goes first: when the root has data too, it is older.
	if accountDir != "" {
		moves = append(moves, dataMoves(accountDir)...)
	}
	moves = append(moves, dataMoves("")...)
	return existingMoves(source, moves), nil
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
			"%s holds %d accounts: move the data of the one to keep into %s, then start the daemon again",
			filepath.Join(source, legacyAccountsDirName), len(dirs), config.DataDirName)
	}
}

func dataMoves(base string) []layoutMove {
	moves := make([]layoutMove, 0, len(legacyDataEntries))
	for _, group := range legacyDataEntries {
		move := layoutMove{}
		for _, name := range group {
			move.from = append(move.from, filepath.Join(base, name))
			move.to = append(move.to, filepath.Join(config.DataDirName, name))
		}
		moves = append(moves, move)
	}
	return moves
}

func single(from, to string) layoutMove {
	return layoutMove{from: []string{from}, to: []string{to}}
}

// existingMoves keeps the moves whose first source entry exists. A memory
// directory at the root moves only when it holds the 0.28 memory index: a
// 0.27 memory directory there is migrated by the memory service itself.
func existingMoves(source string, moves []layoutMove) []layoutMove {
	var kept []layoutMove
	for _, move := range moves {
		first := filepath.Join(source, move.from[0])
		if !exists(first) {
			continue
		}
		if move.from[0] == "memory" && !exists(filepath.Join(first, "memory.db")) {
			continue
		}
		kept = append(kept, move)
	}
	return kept
}

func exists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

// stopLegacyDaemon stops the daemon that holds the older layout's lock, so
// no daemon writes to the entries while they move.
func stopLegacyDaemon(legacyDir string) error {
	statePath := filepath.Join(legacyDir, daemonruntime.StateFileName)
	lockPath := daemonruntime.LockFilePathForState(statePath)
	if pid := resolveStopPID(lockPath, statePath); pid > 0 {
		log.Info().Int("pid", pid).Str("dir", legacyDir).Msg("stopping the daemon of the older home layout")
		if err := stopPID(pid, legacyStopTimeout); err != nil && !errors.Is(err, ErrNotRunning) {
			return fmt.Errorf("stop the daemon of %s: %w", legacyDir, err)
		}
	}
	if daemonruntime.IsLockHeld(lockPath) {
		return fmt.Errorf("a daemon still holds %s: stop it, then start the daemon again", lockPath)
	}
	return nil
}

// removeLegacyRuntimeFiles removes the state and lock files of the stopped
// daemon; the current layout keeps them in the run directory.
func removeLegacyRuntimeFiles(legacyDir string) error {
	statePath := filepath.Join(legacyDir, daemonruntime.StateFileName)
	for _, path := range []string{statePath, daemonruntime.LockFilePathForState(statePath)} {
		if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("remove %s: %w", path, err)
		}
	}
	return nil
}

// moveLegacyGroup moves the entries of one group, or none of them when the
// first target exists: a database never moves apart from its -wal and -shm.
func moveLegacyGroup(source, yishanHome string, move layoutMove) (bool, error) {
	firstTarget := filepath.Join(yishanHome, move.to[0])
	if exists(firstTarget) {
		log.Warn().Str("source", filepath.Join(source, move.from[0])).Str("target", firstTarget).
			Msg("older home layout entry not moved: the target exists")
		return false, nil
	}
	moved := false
	for i := range move.from {
		entryMoved, err := moveLegacyEntry(filepath.Join(source, move.from[i]), filepath.Join(yishanHome, move.to[i]))
		if err != nil {
			return moved, err
		}
		moved = moved || entryMoved
	}
	return moved, nil
}

func moveLegacyEntry(from, to string) (bool, error) {
	if exists(to) {
		log.Warn().Str("source", from).Str("target", to).Msg("older home layout entry not moved: the target exists")
		return false, nil
	}
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return false, fmt.Errorf("create %s: %w", filepath.Dir(to), err)
	}
	if err := os.Rename(from, to); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return false, nil // absent, or another process moved it first
		}
		return false, fmt.Errorf("move %s to %s: %w", from, to, err)
	}
	log.Info().Str("source", from).Str("target", to).Msg("moved older home layout entry")
	return true, nil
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
