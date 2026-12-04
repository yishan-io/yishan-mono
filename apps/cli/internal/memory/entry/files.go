package entry

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const (
	fileMode      = 0o644
	directoryMode = 0o755
)

// Path returns the file path of slug in dir.
func Path(dir string, slug string) string {
	return filepath.Join(dir, slug+FileExt)
}

// SlugOf returns the slug a file name stands for, and false when the name is
// not an entry file: the index, a hidden or temporary file, or another type.
func SlugOf(name string) (string, bool) {
	if !strings.HasSuffix(name, FileExt) || strings.HasPrefix(name, ".") || strings.EqualFold(name, IndexFileName) {
		return "", false
	}
	return strings.TrimSuffix(name, FileExt), true
}

// Load reads the entry slug from dir.
func Load(dir string, slug string) (Entry, error) {
	if err := ValidateSlug(slug); err != nil {
		return Entry{}, err
	}
	data, err := readRegularFile(Path(dir, slug))
	if errors.Is(err, fs.ErrNotExist) {
		return Entry{}, fmt.Errorf("%w: %s", ErrNotFound, slug)
	}
	if err != nil {
		return Entry{}, err
	}
	return Parse(slug, data)
}

// LoadAll reads every entry file in dir, sorted by slug. A file that breaks
// the format is reported in the second result and left out of the first. A
// missing dir holds no entries.
func LoadAll(dir string) ([]Entry, []error) {
	items, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, []error{fmt.Errorf("read memory directory %s: %w", dir, err)}
	}
	var entries []Entry
	var problems []error
	for _, item := range items {
		slug, ok := SlugOf(item.Name())
		if !ok || !item.Type().IsRegular() {
			continue
		}
		loaded, err := Load(dir, slug)
		if err != nil {
			problems = append(problems, err)
			continue
		}
		entries = append(entries, loaded)
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Slug < entries[j].Slug })
	return entries, problems
}

// Save writes e to dir atomically, replacing an existing file of its slug.
func Save(dir string, e Entry) error {
	data, err := e.Marshal()
	if err != nil {
		return err
	}
	return writeAtomic(Path(dir, e.Slug), data)
}

// Restore writes data, the whole content of an entry file, as the entry
// slug in dir. The content must parse as that entry; it is written as given,
// so a restored file matches the recorded one byte for byte.
func Restore(dir string, slug string, data []byte) error {
	if _, err := Parse(slug, data); err != nil {
		return err
	}
	return writeAtomic(Path(dir, slug), data)
}

// Remove deletes the entry slug from dir.
func Remove(dir string, slug string) error {
	if err := ValidateSlug(slug); err != nil {
		return err
	}
	err := os.Remove(Path(dir, slug))
	if errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("%w: %s", ErrNotFound, slug)
	}
	if err != nil {
		return fmt.Errorf("remove memory entry %s: %w", slug, err)
	}
	return nil
}

// readRegularFile reads path, refusing a symbolic link: an entry is always a
// file of its own directory.
func readRegularFile(path string) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("%w: %s is not a regular file", ErrInvalid, filepath.Base(path))
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", filepath.Base(path), err)
	}
	return data, nil
}

// writeAtomic replaces path without exposing a partial write. It refuses to
// write through a symbolic link.
func writeAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, directoryMode); err != nil {
		return fmt.Errorf("create memory directory: %w", err)
	}
	if info, err := os.Lstat(path); err == nil && !info.Mode().IsRegular() {
		return fmt.Errorf("%w: %s is not a regular file", ErrInvalid, filepath.Base(path))
	}
	temp, err := os.CreateTemp(dir, "."+filepath.Base(path)+"-*.tmp")
	if err != nil {
		return fmt.Errorf("create temporary file: %w", err)
	}
	tempPath := temp.Name()
	defer func() { _ = os.Remove(tempPath) }() // a no-op once the rename succeeds
	if err := writeAndClose(temp, data); err != nil {
		return err
	}
	if err := os.Rename(tempPath, path); err != nil {
		return fmt.Errorf("replace %s: %w", filepath.Base(path), err)
	}
	return nil
}

func writeAndClose(file *os.File, data []byte) error {
	err := file.Chmod(fileMode)
	if err == nil {
		_, err = file.Write(data)
	}
	if err == nil {
		err = file.Sync()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return fmt.Errorf("write temporary file: %w", err)
	}
	return nil
}
