package index

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// SourceFolder identifies a document in a linked folder: a markdown folder
// outside Yishan, such as an Obsidian vault, that the user linked to a scope.
const SourceFolder = "folder"

const (
	// maxFolderFileSize leaves out larger files, which are rarely notes.
	maxFolderFileSize = 1 << 20
	// maxFolderFiles bounds the documents indexed from one folder.
	maxFolderFiles = 20000
)

// Folder problems, as FolderStatus reports them.
const (
	FolderMissing      = "missing"
	FolderNotDirectory = "notDirectory"
	FolderUnreadable   = "unreadable"
	FolderTruncated    = "truncated"
)

// FolderRef is one linked folder. User folders belong to the user scope;
// the others to ProjectID.
type FolderRef struct {
	Dir       string
	ProjectID string
	User      bool
}

func (f FolderRef) scope() string {
	if f.User {
		return ScopeUser
	}
	return ""
}

// FolderStatus is what a folder sync found: the documents indexed from the
// folder, and a problem when the folder could not be read in full.
type FolderStatus struct {
	Dir     string
	Files   int
	Problem string
}

// folderRow is what a sync compares a folder document against.
type folderRow struct {
	projectPath string
	projectID   string
	scope       string
	indexedAt   int64
}

// ReconcileFolders makes the folder documents of the index match folders:
// it indexes new and changed files and drops the rows of files and folders
// that are gone. Only files changed since they were indexed are read again.
// It never writes to a folder.
func (db *DB) ReconcileFolders(folders []FolderRef) ([]FolderStatus, error) {
	rows, err := db.folderRows()
	if err != nil {
		return nil, fmt.Errorf("read indexed folder documents: %w", err)
	}
	seen := map[string]bool{}
	statuses := make([]FolderStatus, 0, len(folders))
	for _, folder := range folders {
		status, err := db.syncFolder(folder, rows, seen)
		if err != nil {
			return statuses, err
		}
		statuses = append(statuses, status)
	}
	for path := range rows {
		if seen[path] {
			continue
		}
		if err := db.DeleteByPath(path); err != nil {
			return statuses, fmt.Errorf("delete folder document %s: %w", path, err)
		}
	}
	return statuses, nil
}

func (db *DB) syncFolder(folder FolderRef, rows map[string]folderRow, seen map[string]bool) (FolderStatus, error) {
	status := FolderStatus{Dir: folder.Dir}
	if problem := folderProblem(folder.Dir); problem != "" {
		status.Problem = problem
		return status, nil
	}
	files, truncated := folderFiles(folder.Dir)
	if truncated {
		status.Problem = FolderTruncated
	}
	now := time.Now().Unix()
	for _, file := range files {
		if seen[file.path] {
			continue // already indexed from another folder
		}
		if !isFolderRowCurrent(rows, file, folder) {
			body, err := os.ReadFile(file.path)
			if err != nil {
				continue // gone or unreadable since the walk
			}
			indexed := diskFile{
				Path: file.path, Body: string(body), Fingerprint: fingerprint(body), ProjectPath: folder.Dir,
				ProjectID: folder.ProjectID, Source: SourceFolder, Scope: folder.scope(), explicitType: FileTypeDoc,
			}.row(now)
			if err := db.UpsertFile(indexed); err != nil {
				return status, fmt.Errorf("index folder document %s: %w", file.path, err)
			}
		}
		seen[file.path], status.Files = true, status.Files+1
	}
	return status, nil
}

// isFolderRowCurrent reports whether file's row belongs to folder and was
// indexed after the file last changed.
func isFolderRowCurrent(rows map[string]folderRow, file folderFile, folder FolderRef) bool {
	row, found := rows[file.path]
	return found && row.projectPath == folder.Dir && row.projectID == folder.ProjectID &&
		row.scope == folder.scope() && file.modified < row.indexedAt
}

// folderProblem says why dir cannot be indexed, or "" when it can.
func folderProblem(dir string) string {
	info, err := os.Stat(dir)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return FolderMissing
	case err != nil:
		return FolderUnreadable
	case !info.IsDir():
		return FolderNotDirectory
	}
	if _, err := os.ReadDir(dir); err != nil {
		return FolderUnreadable
	}
	return ""
}

type folderFile struct {
	path     string
	modified int64
}

// folderFiles lists the markdown files of a folder. Hidden files and
// directories (.obsidian, .trash, .git) are left out, and so are files over
// maxFolderFileSize. truncated reports that the walk stopped at
// maxFolderFiles. Symbolic links are not followed.
func folderFiles(dir string) (files []folderFile, truncated bool) {
	_ = filepath.WalkDir(dir, func(path string, item fs.DirEntry, err error) error {
		if err != nil {
			return nil // skip what cannot be read; index the rest
		}
		if path != dir && strings.HasPrefix(item.Name(), ".") {
			if item.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if item.IsDir() || !item.Type().IsRegular() || !strings.HasSuffix(item.Name(), ".md") {
			return nil
		}
		info, err := item.Info()
		if err != nil || info.Size() > maxFolderFileSize {
			return nil
		}
		if len(files) == maxFolderFiles {
			truncated = true
			return filepath.SkipAll
		}
		files = append(files, folderFile{path: path, modified: info.ModTime().Unix()})
		return nil
	})
	return files, truncated
}

func (db *DB) folderRows() (map[string]folderRow, error) {
	db.mu.RLock()
	defer db.mu.RUnlock()
	rows, err := db.conn.Query(
		`SELECT path, project_path, project_id, scope, indexed_at FROM memory_files WHERE source = ?`, SourceFolder)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	found := map[string]folderRow{}
	for rows.Next() {
		var path string
		var row folderRow
		if err := rows.Scan(&path, &row.projectPath, &row.projectID, &row.scope, &row.indexedAt); err != nil {
			return nil, err
		}
		found[path] = row
	}
	return found, rows.Err()
}

// Document is an indexed document as a reader sees it.
type Document struct {
	Path      string
	Source    string
	Folder    string
	ProjectID string
	User      bool
}

// DocumentAt returns the indexed document or task document at path. Memory
// entries are not documents: they are read by slug.
func (db *DB) DocumentAt(path string) (Document, bool, error) {
	file, found, err := db.GetByPath(path)
	if err != nil || !found || file.Source == SourceEntry {
		return Document{}, false, err
	}
	doc := Document{Path: file.Path, Source: file.Source, ProjectID: file.ProjectID, User: file.Scope == ScopeUser}
	if file.Source == SourceFolder {
		doc.Folder = file.ProjectPath
	}
	return doc, true, nil
}
