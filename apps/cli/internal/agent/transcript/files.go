package transcript

import (
	"bufio"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// SessionFile is one agent session file (or database) and its modification time.
type SessionFile struct {
	Path    string
	ModTime time.Time
}

// ListOptions tunes ListSessionFiles.
type ListOptions struct {
	// Suffix is the required file name suffix, e.g. ".jsonl".
	Suffix string
	// ModifiedSince skips files last modified before it. Zero means no filter.
	ModifiedSince time.Time
	// Lenient ignores walk and stat errors instead of failing the listing.
	Lenient bool
}

// ListSessionFiles walks roots and returns every file matching opts, deduplicated by
// path, in walk order (roots in the given order, lexical within each root). Blank and
// missing roots are skipped. Callers sort the result as they need.
func ListSessionFiles(roots []string, opts ListOptions) ([]SessionFile, error) {
	seen := make(map[string]struct{})
	files := make([]SessionFile, 0, 64)
	for _, root := range roots {
		if strings.TrimSpace(root) == "" {
			continue
		}
		err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
			if walkErr != nil {
				if opts.Lenient || os.IsNotExist(walkErr) {
					return nil
				}
				return walkErr
			}
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), opts.Suffix) {
				return nil
			}
			if _, dup := seen[path]; dup {
				return nil
			}
			file, keep := statSessionFile(path, entry, opts)
			if keep {
				seen[path] = struct{}{}
				files = append(files, file)
			}
			return nil
		})
		if err != nil {
			return nil, fmt.Errorf("walk session root %q: %w", root, err)
		}
	}
	return files, nil
}

// statSessionFile applies the modification-time filter. A file whose mtime cannot
// be read is dropped in lenient mode and kept (so it is still scanned) otherwise.
func statSessionFile(path string, entry fs.DirEntry, opts ListOptions) (SessionFile, bool) {
	info, err := entry.Info()
	if err != nil {
		return SessionFile{Path: path}, !opts.Lenient
	}
	file := SessionFile{Path: path, ModTime: info.ModTime()}
	if !opts.ModifiedSince.IsZero() && file.ModTime.UTC().Before(opts.ModifiedSince) {
		return file, false
	}
	return file, true
}

// SortByModTime orders files by modification time, newest first when newestFirst is
// set. The sort is stable, so equal times keep their input order.
func SortByModTime(files []SessionFile, newestFirst bool) {
	sort.SliceStable(files, func(i, j int) bool {
		if newestFirst {
			return files[i].ModTime.After(files[j].ModTime)
		}
		return files[i].ModTime.Before(files[j].ModTime)
	})
}

// SortByPath orders files lexically by path.
func SortByPath(files []SessionFile) {
	sort.Slice(files, func(i, j int) bool { return files[i].Path < files[j].Path })
}

// FilePaths returns the paths of files in order.
func FilePaths(files []SessionFile) []string {
	paths := make([]string, len(files))
	for i, file := range files {
		paths[i] = file.Path
	}
	return paths
}

// OpenCodeDatabases lists the opencode*.db SQLite files directly in dataDir, sorted by
// name. A missing dataDir yields no files and no error.
func OpenCodeDatabases(dataDir string) ([]SessionFile, error) {
	entries, err := os.ReadDir(dataDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, fmt.Errorf("read opencode data dir %q: %w", dataDir, err)
	}
	files := make([]SessionFile, 0, len(entries))
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasPrefix(name, "opencode") || !strings.HasSuffix(name, ".db") {
			continue
		}
		file := SessionFile{Path: filepath.Join(dataDir, name)}
		if info, err := entry.Info(); err == nil {
			file.ModTime = info.ModTime()
		}
		files = append(files, file)
	}
	return files, nil
}

// ForEachLine calls fn with every line of the file at path. Lines longer than
// maxLineBytes fail the read. The slice passed to fn is only valid during the call.
// Returning an error from fn stops the iteration and returns that error unwrapped.
func ForEachLine(path string, maxLineBytes int, fn func(line []byte) error) error {
	handle, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("open session file %q: %w", path, err)
	}
	defer handle.Close()

	scanner := bufio.NewScanner(handle)
	scanner.Buffer(make([]byte, 0, 64*1024), maxLineBytes)
	for scanner.Scan() {
		if err := fn(scanner.Bytes()); err != nil {
			return err
		}
	}
	if err := scanner.Err(); err != nil {
		return fmt.Errorf("scan session file %q: %w", path, err)
	}
	return nil
}
