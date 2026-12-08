package layout2

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/upgrade/layouts"
)

// moveEntryDir moves the files of from into to and returns how many entries
// it moved. It refuses a directory holding anything but files before it
// changes anything. Run again after a failure, it moves what is left: a
// file already moved with the same content is not a conflict.
func moveEntryDir(ctx context.Context, b layouts.Backup, from, to, memoryDB string) (int, error) {
	names, err := entryDirFiles(from)
	if err != nil {
		return 0, err
	}
	if err := b.Save(from); err != nil {
		return 0, err
	}
	// The history first: a retry finds the directory as long as files are
	// left in it, and repointing again changes nothing.
	if err := repointMemoryDB(ctx, memoryDB, from, to); err != nil {
		return 0, err
	}
	if err := os.MkdirAll(to, 0o755); err != nil {
		return 0, fmt.Errorf("create %s: %w", to, err)
	}
	count := 0
	for _, name := range names {
		if err := moveFile(filepath.Join(from, name), filepath.Join(to, name)); err != nil {
			return count, err
		}
		if strings.HasSuffix(name, ".md") {
			count++
		}
	}
	if err := removeFile(filepath.Join(from, entryIndexFileName)); err != nil {
		return count, err
	}
	if err := os.Remove(from); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return count, fmt.Errorf("remove %s: %w", from, err)
	}
	return count, nil
}

// entryDirFiles lists the files of an entry directory to move, without
// INDEX.md. It refuses a directory holding anything but files.
func entryDirFiles(dir string) ([]string, error) {
	items, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", dir, err)
	}
	var names []string
	for _, item := range items {
		if !item.Type().IsRegular() {
			return nil, fmt.Errorf("%s holds %s, which is not a file; move it by hand", dir, item.Name())
		}
		if item.Name() != entryIndexFileName {
			names = append(names, item.Name())
		}
	}
	return names, nil
}

// repointMemoryDB points the changes recorded for the directory from, and
// the curation marks kept for it, at the directory to. A home without the
// memory database or its tables has nothing to point.
func repointMemoryDB(ctx context.Context, path, from, to string) error {
	if !layouts.Exists(path) {
		return nil
	}
	database, err := sql.Open("sqlite", path)
	if err != nil {
		return fmt.Errorf("open the memory database: %w", err)
	}
	defer func() { _ = database.Close() }() // each update is committed on its own
	statements := map[string]string{
		"memory_history":          `UPDATE memory_history SET dir = ? WHERE dir = ?`,
		"memory_extraction_marks": `UPDATE OR REPLACE memory_extraction_marks SET key = ? WHERE key = ?`,
	}
	for _, table := range []string{"memory_history", "memory_extraction_marks"} {
		var found int
		err := database.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?`, table).Scan(&found)
		if err != nil {
			return fmt.Errorf("read the memory database: %w", err)
		}
		if found == 0 {
			continue
		}
		if _, err := database.ExecContext(ctx, statements[table], to, from); err != nil {
			return fmt.Errorf("update %s: %w", table, err)
		}
	}
	return nil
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
		return fmt.Errorf("%s exists with other content", to)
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
