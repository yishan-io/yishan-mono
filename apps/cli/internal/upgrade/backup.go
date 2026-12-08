package upgrade

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	// BackupsDirName holds one directory per upgrade, under the home.
	BackupsDirName   = "backups"
	manifestFileName = "manifest.json"
	reportFileName   = "report.md"
	// externalDirName holds the backed-up files from outside the home, such
	// as a MEMORY.md in a clone, under their absolute path.
	externalDirName  = "external"
	backupTimeFormat = "20060102-150405"
)

// manifest lists what a backup holds and what the upgrade created, so a
// restore can put the home back as it was.
type manifest struct {
	FromLayout int          `json:"fromLayout"`
	CreatedAt  time.Time    `json:"createdAt"`
	Files      []backupFile `json:"files"`
	// Created are the paths the upgrade put there. A restore sets them aside.
	Created []string `json:"created"`
}

// backupFile is one backed-up file or symlink.
type backupFile struct {
	Path   string      `json:"path"`   // the original absolute path
	Backup string      `json:"backup"` // relative to the backup directory
	Mode   fs.FileMode `json:"mode"`
	SHA256 string      `json:"sha256,omitempty"`
	Link   string      `json:"link,omitempty"` // a symlink's target
}

// backup copies files into one backup directory and keeps its manifest
// written, so even a failed upgrade leaves a usable backup.
type backup struct {
	home     string
	dir      string
	manifest manifest
	saved    map[string]bool
}

// newBackup creates backups/<prefix>-<time>/ in home.
func newBackup(home, prefix string, fromLayout int, now time.Time) (*backup, error) {
	root := filepath.Join(home, BackupsDirName)
	if err := os.MkdirAll(root, 0o700); err != nil {
		return nil, fmt.Errorf("create the backups dir: %w", err)
	}
	dir, err := makeUniqueDir(root, prefix+"-"+now.Format(backupTimeFormat))
	if err != nil {
		return nil, err
	}
	b := &backup{
		home: home, dir: dir, saved: map[string]bool{},
		manifest: manifest{FromLayout: fromLayout, CreatedAt: now.UTC()},
	}
	return b, b.writeManifest()
}

// makeUniqueDir creates root/name, or root/name-2 and so on when it exists.
func makeUniqueDir(root, name string) (string, error) {
	dir := filepath.Join(root, name)
	for i := 2; ; i++ {
		err := os.Mkdir(dir, 0o700)
		if err == nil {
			return dir, nil
		}
		if !errors.Is(err, fs.ErrExist) {
			return "", fmt.Errorf("create %s: %w", dir, err)
		}
		dir = filepath.Join(root, fmt.Sprintf("%s-%d", name, i))
	}
}

// relDir is the backup directory relative to the home.
func (b *backup) relDir() string {
	rel, err := filepath.Rel(b.home, b.dir)
	if err != nil {
		return b.dir
	}
	return rel
}

// save copies paths, files or whole directories, into the backup. Missing
// paths are skipped; a path saved before is not copied again, and neither is
// one inside a path recorded as created: what is there now the upgrade wrote.
func (b *backup) save(paths ...string) error {
	for _, path := range paths {
		err := filepath.WalkDir(path, func(walked string, entry fs.DirEntry, err error) error {
			if errors.Is(err, fs.ErrNotExist) && walked == path {
				return nil
			}
			if err != nil || entry.IsDir() || b.saved[walked] || insideAny(walked, b.manifest.Created) {
				return err
			}
			return b.saveEntry(walked, entry)
		})
		if err != nil {
			return fmt.Errorf("back up %s: %w", path, err)
		}
	}
	return b.writeManifest()
}

func (b *backup) saveEntry(path string, entry fs.DirEntry) error {
	info, err := entry.Info()
	if err != nil {
		return err
	}
	file := backupFile{Path: path, Backup: b.backupPath(path), Mode: info.Mode()}
	target := filepath.Join(b.dir, file.Backup)
	if err := os.MkdirAll(filepath.Dir(target), 0o700); err != nil {
		return err
	}
	switch {
	case info.Mode()&fs.ModeSymlink != 0:
		file.Link, err = os.Readlink(path)
		if err == nil {
			err = os.Symlink(file.Link, target)
		}
	case info.Mode().IsRegular():
		file.SHA256, err = copyFile(path, target, info.Mode().Perm())
	default:
		return nil // sockets and the like are not data
	}
	if err != nil {
		return err
	}
	b.saved[path] = true
	b.manifest.Files = append(b.manifest.Files, file)
	return nil
}

// backupPath places a file inside the home at its home-relative path, and
// any other file under external/ at its absolute path.
func (b *backup) backupPath(path string) string {
	return homeOrExternalPath(b.home, path)
}

func homeOrExternalPath(home, path string) string {
	if rel, ok := relInside(home, path); ok {
		return rel
	}
	volume := filepath.VolumeName(path)
	rest := strings.TrimPrefix(path[len(volume):], string(filepath.Separator))
	return filepath.Join(externalDirName, strings.TrimSuffix(volume, ":"), rest)
}

// created records paths the upgrade is about to create.
func (b *backup) created(paths ...string) error {
	b.manifest.Created = append(b.manifest.Created, paths...)
	return b.writeManifest()
}

func (b *backup) writeManifest() error {
	raw, err := json.MarshalIndent(b.manifest, "", "  ")
	if err != nil {
		return fmt.Errorf("encode the backup manifest: %w", err)
	}
	if err := os.WriteFile(filepath.Join(b.dir, manifestFileName), append(raw, '\n'), 0o600); err != nil {
		return fmt.Errorf("write the backup manifest: %w", err)
	}
	return nil
}

func readManifest(dir string) (manifest, error) {
	raw, err := os.ReadFile(filepath.Join(dir, manifestFileName))
	if err != nil {
		return manifest{}, fmt.Errorf("read the backup manifest: %w", err)
	}
	var m manifest
	if err := json.Unmarshal(raw, &m); err != nil {
		return manifest{}, fmt.Errorf("parse the backup manifest: %w", err)
	}
	return m, nil
}

// copyFile copies from to a new file to and returns the sha256 of what it
// wrote.
func copyFile(from, to string, perm fs.FileMode) (string, error) {
	source, err := os.Open(from)
	if err != nil {
		return "", err
	}
	defer func() { _ = source.Close() }() // read-only
	target, err := os.OpenFile(to, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, perm)
	if err != nil {
		return "", err
	}
	hash := sha256.New()
	if _, err := io.Copy(io.MultiWriter(target, hash), source); err != nil {
		_ = target.Close() // the copy error is the one to report
		return "", err
	}
	if err := target.Close(); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func fileSHA256(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer func() { _ = file.Close() }() // read-only
	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

// relInside returns path relative to dir when path is inside dir.
func relInside(dir, path string) (string, bool) {
	rel, err := filepath.Rel(dir, path)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", false
	}
	return rel, true
}

// holdsMarker reports whether the backup holds the home marker, which a
// restore then puts back instead of removing it.
func (m manifest) holdsMarker(home string) bool {
	for _, file := range m.Files {
		if file.Path == markerPath(home) {
			return true
		}
	}
	return false
}
