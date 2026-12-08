package upgrade

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/platform/config"
)

// setAsidePrefix names the directory a restore moves the upgraded entries to.
const setAsidePrefix = "set-aside"

// Restore puts the files of a backup back where they were and sets aside
// what the upgrade created, under backups/set-aside-<time>/, so the home is
// as it was before the upgrade. A backup that holds the home marker puts it
// back; otherwise the marker is removed. backupName is a directory under backups/ or a path.
// It stops the daemon first and checks the whole backup before it changes
// anything. It returns the set-aside directory.
func Restore(home, backupName string, now time.Time) (string, error) {
	dir := backupName
	if !filepath.IsAbs(dir) {
		dir = filepath.Join(home, BackupsDirName, backupName)
	}
	m, err := readManifest(dir)
	if err != nil {
		return "", err
	}
	if err := verifyBackup(dir, m); err != nil {
		return "", err
	}
	if err := stopDaemons(home); err != nil {
		return "", err
	}
	setAside, err := makeUniqueDir(filepath.Join(home, BackupsDirName), setAsidePrefix+"-"+now.Format(backupTimeFormat))
	if err != nil {
		return "", err
	}
	// Parents first: a created path inside another moves along with it.
	created := slices.Clone(m.Created)
	slices.SortStableFunc(created, func(a, b string) int {
		return strings.Count(filepath.Clean(a), string(filepath.Separator)) -
			strings.Count(filepath.Clean(b), string(filepath.Separator))
	})
	for _, path := range created {
		if err := moveAside(home, setAside, path); err != nil {
			return setAside, err
		}
	}
	for _, file := range m.Files {
		if err := restoreFile(dir, home, setAside, file); err != nil {
			return setAside, err
		}
	}
	if m.holdsMarker(home) {
		return setAside, nil
	}
	return setAside, removeMarker(home)
}

// verifyBackup checks that every backed-up file is there and unchanged.
func verifyBackup(dir string, m manifest) error {
	for _, file := range m.Files {
		if file.Link != "" {
			continue
		}
		sum, err := fileSHA256(filepath.Join(dir, file.Backup))
		if err != nil {
			return fmt.Errorf("check the backup: %w", err)
		}
		if sum != file.SHA256 {
			return fmt.Errorf("check the backup: %s changed since the upgrade", file.Backup)
		}
	}
	return nil
}

// stopDaemons stops the daemon of every layout of home.
func stopDaemons(home string) error {
	for _, dir := range append([]string{filepath.Join(home, config.RunDirName)}, legacySourceDirs(home)...) {
		if !exists(dir) {
			continue
		}
		if err := daemonctl.StopIn(dir, stopTimeout); err != nil {
			return err
		}
	}
	return nil
}

// moveAside moves path, when it is there, into the set-aside directory at
// its home-relative path.
func moveAside(home, setAside, path string) error {
	if !exists(path) {
		return nil
	}
	target := filepath.Join(setAside, homeOrExternalPath(home, path))
	if err := os.MkdirAll(filepath.Dir(target), 0o700); err != nil {
		return fmt.Errorf("set aside %s: %w", path, err)
	}
	if err := os.Rename(path, target); err != nil {
		return fmt.Errorf("set aside %s: %w", path, err)
	}
	log.Info().Str("path", path).Str("to", target).Msg("restore: set aside")
	return nil
}

// restoreFile puts one backed-up file back. A different file in its place
// is set aside first.
func restoreFile(dir, home, setAside string, file backupFile) error {
	if file.Link == "" {
		if sum, err := fileSHA256(file.Path); err == nil && sum == file.SHA256 {
			return nil // already the backed-up content
		}
	}
	if err := moveAside(home, setAside, file.Path); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(file.Path), 0o700); err != nil {
		return fmt.Errorf("restore %s: %w", file.Path, err)
	}
	if file.Link != "" {
		if err := os.Symlink(file.Link, file.Path); err != nil {
			return fmt.Errorf("restore %s: %w", file.Path, err)
		}
		return nil
	}
	sum, err := copyFile(filepath.Join(dir, file.Backup), file.Path, file.Mode.Perm())
	if err != nil {
		return fmt.Errorf("restore %s: %w", file.Path, err)
	}
	if sum != file.SHA256 {
		return fmt.Errorf("restore %s: %w", file.Path, errors.New("the copy does not match the backup"))
	}
	return nil
}

// ListBackups returns the backup directory names of home, oldest first.
func ListBackups(home string) ([]string, error) {
	entries, err := os.ReadDir(filepath.Join(home, BackupsDirName))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("list backups: %w", err)
	}
	var names []string
	for _, entry := range entries {
		if entry.IsDir() && exists(filepath.Join(home, BackupsDirName, entry.Name(), manifestFileName)) {
			names = append(names, entry.Name())
		}
	}
	return names, nil
}
