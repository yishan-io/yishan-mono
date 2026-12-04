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
)

// legacyStopTimeout bounds the wait for a daemon of the legacy profile to exit.
const legacyStopTimeout = 10 * time.Second

// LegacyProfileDir returns profiles/default/ of a Yishan home: before 0.28 the
// default profile kept its credential, daemon files, logs and accounts there.
func LegacyProfileDir(yishanHome string) string {
	return filepath.Join(yishanHome, "profiles", "default")
}

// MigrateLegacyProfile moves the entries of profiles/default/ up to the Yishan
// home and reports whether it moved any. It first stops a daemon still running
// from the legacy profile, whose state and lock files it removes rather than
// moves. An entry whose target exists stays where it is, and a warning names
// it. The legacy directories are removed once they are empty.
func MigrateLegacyProfile(yishanHome string) (bool, error) {
	legacyDir := LegacyProfileDir(yishanHome)
	entries, err := os.ReadDir(legacyDir)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read legacy profile dir: %w", err)
	}
	if err := stopLegacyDaemon(legacyDir); err != nil {
		return false, err
	}
	moved := false
	for _, entry := range entries {
		entryMoved, err := moveLegacyEntry(legacyDir, yishanHome, entry.Name())
		if err != nil {
			return moved, err
		}
		moved = moved || entryMoved
	}
	removeIfEmpty(legacyDir)
	removeIfEmpty(filepath.Dir(legacyDir))
	return moved, nil
}

// stopLegacyDaemon stops the daemon that holds the legacy profile's lock, so
// no daemon writes to the entries while they move.
func stopLegacyDaemon(legacyDir string) error {
	statePath := filepath.Join(legacyDir, daemonruntime.StateFileName)
	lockPath := daemonruntime.LockFilePathForState(statePath)
	if pid := resolveStopPID(lockPath, statePath); pid > 0 {
		log.Info().Int("pid", pid).Str("dir", legacyDir).Msg("stopping the daemon of the legacy profile")
		if err := stopPID(pid, legacyStopTimeout); err != nil && !errors.Is(err, ErrNotRunning) {
			return fmt.Errorf("stop the daemon of %s: %w", legacyDir, err)
		}
	}
	if daemonruntime.IsLockHeld(lockPath) {
		return fmt.Errorf("a daemon still holds %s: stop it, then start the daemon again", lockPath)
	}
	return nil
}

// moveLegacyEntry moves one entry of the legacy profile to the Yishan home,
// or removes it when it is a runtime file of the stopped legacy daemon.
func moveLegacyEntry(legacyDir, yishanHome, name string) (bool, error) {
	source := filepath.Join(legacyDir, name)
	if isLegacyRuntimeFile(name) {
		if err := os.Remove(source); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return false, fmt.Errorf("remove %s: %w", source, err)
		}
		return false, nil
	}
	target := filepath.Join(yishanHome, name)
	if _, err := os.Lstat(target); err == nil {
		log.Warn().Str("source", source).Str("target", target).
			Msg("legacy profile entry not moved: the target exists")
		return false, nil
	} else if !errors.Is(err, fs.ErrNotExist) {
		return false, fmt.Errorf("check %s: %w", target, err)
	}
	if err := os.Rename(source, target); err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return false, nil // another process moved it first
		}
		return false, fmt.Errorf("move %s to %s: %w", source, target, err)
	}
	log.Info().Str("source", source).Str("target", target).Msg("moved legacy profile entry")
	return true, nil
}

func isLegacyRuntimeFile(name string) bool {
	return name == daemonruntime.StateFileName || name == filepath.Base(daemonruntime.LockFilePathForState(name))
}

// removeIfEmpty removes dir when it is an empty directory; os.Remove refuses
// a directory that still has entries.
func removeIfEmpty(dir string) {
	_ = os.Remove(dir) // a non-empty or missing dir stays as it is
}
