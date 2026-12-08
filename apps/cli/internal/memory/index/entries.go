package index

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"yishan/apps/cli/internal/memory/entry"
)

// LegacyEntryDirName is the directory inside a context root that held the
// project entries before 0.30. The 0.30 home upgrade moves them to the data
// directory; document indexing still skips a leftover one.
const LegacyEntryDirName = "memory"

// EntryDir is the memory directory of one scope. ProjectID is set for the
// project scope.
type EntryDir struct {
	Dir       string
	Scope     string
	ProjectID string
}

// ProjectEntryDir returns the entry directory of a project: one directory
// per project id under projectsDir.
func ProjectEntryDir(projectsDir string, projectID string) EntryDir {
	return EntryDir{Dir: filepath.Join(projectsDir, projectID), Scope: ScopeProject, ProjectID: projectID}
}

// scanEntryDir reads the entry files of dir. Files that break the entry
// format are reported and not indexed.
func scanEntryDir(dir EntryDir) ([]diskFile, []error) {
	items, err := os.ReadDir(dir.Dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, []error{fmt.Errorf("read memory directory %s: %w", dir.Dir, err)}
	}
	var files []diskFile
	var problems []error
	for _, item := range items {
		if _, ok := entry.SlugOf(item.Name()); !ok || !item.Type().IsRegular() {
			continue
		}
		file, err := readEntryFile(filepath.Join(dir.Dir, item.Name()), dir)
		if err != nil {
			problems = append(problems, err)
			continue
		}
		files = append(files, file)
	}
	return files, problems
}

// readEntryFile reads and parses one entry file into an index row.
func readEntryFile(path string, dir EntryDir) (diskFile, error) {
	slug, _ := entry.SlugOf(filepath.Base(path))
	raw, err := os.ReadFile(path)
	if err != nil {
		return diskFile{}, err
	}
	parsed, err := entry.Parse(slug, raw)
	if err != nil {
		return diskFile{}, fmt.Errorf("%s: %w", path, err)
	}
	return diskFile{
		Path: path, Body: parsed.Body, Fingerprint: fingerprint(raw), ProjectPath: dir.Dir,
		ProjectID: dir.ProjectID, explicitType: fileType(parsed.Type), Source: SourceEntry,
		Scope: dir.Scope, Slug: parsed.Slug, Title: parsed.Title, Status: string(parsed.Status),
	}, nil
}

// IndexEntryFile refreshes the index row of one entry file of dir. A deleted
// file loses its row; a file that breaks the format loses its row and is
// reported. Files that are not entries, such as INDEX.md, are ignored.
func (db *DB) IndexEntryFile(path string, dir EntryDir) error {
	if _, ok := entry.SlugOf(filepath.Base(path)); !ok {
		return nil
	}
	file, err := readEntryFile(path, dir)
	if errors.Is(err, fs.ErrNotExist) {
		return db.DeleteByPath(path)
	}
	if err != nil {
		if deleteErr := db.DeleteByPath(path); deleteErr != nil {
			return errors.Join(err, deleteErr)
		}
		return err
	}
	return db.UpsertFile(file.row(time.Now().Unix()))
}

// IsLegacyEntryPath reports whether path is inside the pre-0.30 project
// entry directory of contextRoot, which is not indexed as documents.
func IsLegacyEntryPath(path string, contextRoot string) bool {
	if contextRoot == "" {
		return false
	}
	_, inside := relInside(filepath.Join(contextRoot, LegacyEntryDirName), filepath.Clean(path))
	return inside
}

// relInside returns path relative to dir when path is inside dir.
func relInside(dir, path string) (string, bool) {
	rel, err := filepath.Rel(dir, path)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", false
	}
	return rel, true
}

// ReconcileEntryDir makes the index rows of one entry directory match its
// files, without touching rows of other directories.
func (db *DB) ReconcileEntryDir(dir EntryDir) (ReconcileResult, error) {
	files, invalid := scanEntryDir(dir)
	dbPaths, err := db.pathsUnder(dir.Dir, SourceEntry)
	if err != nil {
		return ReconcileResult{}, fmt.Errorf("read indexed entries of %s: %w", dir.Dir, err)
	}
	result, diskPaths, err := db.reconcileDiskFiles(files)
	result.Invalid = invalid
	if err != nil {
		return result, err
	}
	err = db.deleteMissingFiles(dbPaths, diskPaths, &result)
	return result, err
}

// pathsUnder lists the indexed paths of one source found under projectPath.
func (db *DB) pathsUnder(projectPath string, source string) ([]string, error) {
	db.mu.RLock()
	defer db.mu.RUnlock()
	rows, err := db.conn.Query(`SELECT path FROM memory_files WHERE project_path = ? AND source = ?`,
		projectPath, source)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var paths []string
	for rows.Next() {
		var path string
		if err := rows.Scan(&path); err != nil {
			return nil, err
		}
		paths = append(paths, path)
	}
	return paths, rows.Err()
}
