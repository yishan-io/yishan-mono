package memory

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
)

// LegacyEntryDir returns the directory of a context root that held the
// project entries before 0.30.
func LegacyEntryDir(contextRoot string) string {
	return filepath.Join(contextRoot, index.LegacyEntryDirName)
}

// MoveLegacyProjectEntries moves the entries a context root held before 0.30
// into the project's entry directory and returns how many entries it moved.
// The recorded history and curation marks follow the entries, INDEX.md is
// rebuilt and the emptied directory is removed. A missing directory is not
// an error. Run again after a failure, it moves what is left: a file already
// moved with the same content is not a conflict.
func (s *Service) MoveLegacyProjectEntries(ctx context.Context, contextRoot, projectID string) (int, error) {
	from := LegacyEntryDir(contextRoot)
	names, err := legacyEntryFiles(from)
	if err != nil || names == nil {
		return 0, err
	}
	dir, err := s.projectEntryDir(ctx, projectID)
	if err != nil {
		return 0, err
	}
	defer s.lockDir(dir.Dir)()
	if err := os.MkdirAll(dir.Dir, 0o755); err != nil {
		return 0, fmt.Errorf("create %s: %w", dir.Dir, err)
	}
	moved := 0
	for _, name := range names {
		if err := moveFile(filepath.Join(from, name), filepath.Join(dir.Dir, name)); err != nil {
			return moved, err
		}
		if _, ok := entry.SlugOf(name); ok {
			moved++
		}
	}
	if err := s.history.MoveDir(ctx, from, dir.Dir); err != nil {
		return moved, err
	}
	if err := s.marks.Rekey(ctx, from, dir.Dir); err != nil {
		return moved, err
	}
	if err := removeLegacyEntryDir(from); err != nil {
		return moved, err
	}
	s.refreshDirIndex(dir)
	if _, err := s.db.ReconcileEntryDir(dir); err != nil {
		return moved, fmt.Errorf("index %s: %w", dir.Dir, err)
	}
	if _, err := s.db.ReconcileEntryDir(index.EntryDir{Dir: from}); err != nil {
		return moved, fmt.Errorf("drop the index rows of %s: %w", from, err)
	}
	log.Info().Str("from", from).Str("to", dir.Dir).Int("entries", moved).Msg("memory moved project entries")
	return moved, nil
}

// legacyEntryFiles lists the files of a pre-0.30 entry directory to move,
// without INDEX.md, which is rebuilt. It returns nil for a missing directory
// and refuses one holding anything but files, before anything moves.
func legacyEntryFiles(dir string) ([]string, error) {
	items, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", dir, err)
	}
	names := []string{}
	for _, item := range items {
		if !item.Type().IsRegular() {
			return nil, fmt.Errorf("%s holds %s, which is not a file; move it by hand", dir, item.Name())
		}
		if item.Name() != entry.IndexFileName {
			names = append(names, item.Name())
		}
	}
	return names, nil
}

// moveFile moves the file from to the path to. A file already at to with the
// same content only drops from; a different one is a conflict.
func moveFile(from, to string) error {
	data, err := os.ReadFile(from)
	if err != nil {
		return fmt.Errorf("read %s: %w", from, err)
	}
	existing, err := os.ReadFile(to)
	switch {
	case err == nil && bytes.Equal(existing, data):
		return removeFile(from)
	case err == nil:
		return fmt.Errorf("move %s: %s exists with other content", from, to)
	case !errors.Is(err, fs.ErrNotExist):
		return fmt.Errorf("read %s: %w", to, err)
	}
	if err := os.Rename(from, to); err == nil {
		return nil
	}
	// Another file system, such as a project's own .my-context directory.
	info, err := os.Stat(from)
	if err != nil {
		return fmt.Errorf("move %s: %w", from, err)
	}
	if err := os.WriteFile(to, data, info.Mode().Perm()); err != nil {
		return fmt.Errorf("move %s: %w", from, err)
	}
	return removeFile(from)
}

func removeFile(path string) error {
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("remove %s: %w", path, err)
	}
	return nil
}

// removeLegacyEntryDir removes the emptied directory with its INDEX.md.
func removeLegacyEntryDir(dir string) error {
	if err := removeFile(filepath.Join(dir, entry.IndexFileName)); err != nil {
		return err
	}
	if err := os.Remove(dir); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("remove %s: %w", dir, err)
	}
	return nil
}
