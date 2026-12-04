package index

import (
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"yishan/apps/cli/internal/platform/config"
)

// WorkspaceRef carries the workspace metadata needed for memory indexing.
// WorktreePath is the git worktree directory that contains the .my-context symlink.
// ProjectID is the project ID from the Workspace struct (may be empty for unregistered workspaces).
type WorkspaceRef struct {
	WorktreePath string
	ProjectID    string
}

const (
	architectureDir = "architecture"
	archiveDir      = "archive"
	tasksDir        = "tasks"
	futureDir       = "future-improvement"
)

// classifyFileType derives fileType from the path relative to the canonical
// context root (~/.yishan/contexts/<repoKey>/).
// contextRoot must be the resolved (non-symlink) context directory.
func classifyFileType(absPath string, contextRoot string) fileType {
	rel, err := filepath.Rel(contextRoot, absPath)
	if contextRoot == "" || err != nil {
		return FileTypeDoc
	}
	parts := strings.SplitN(filepath.ToSlash(rel), "/", 3)
	if len(parts) < 2 {
		// Outside contextRoot, or directly under it.
		return FileTypeDoc
	}
	switch parts[0] {
	case architectureDir:
		return FileTypeArchitecture
	case archiveDir:
		return FileTypeArchive
	case tasksDir:
		return FileTypeTask
	case futureDir:
		return FileTypeFuture
	default:
		return FileTypeDoc
	}
}

// ResolveContextRoot resolves the .my-context symlink inside worktreePath to
// its canonical target. Returns "" if the symlink does not exist.
func ResolveContextRoot(worktreePath string) string {
	linkPath := filepath.Join(worktreePath, config.ContextDirName)
	resolved, err := filepath.EvalSymlinks(linkPath)
	if err != nil {
		// Symlink absent or broken — fall back to the literal path.
		// This handles the case where .my-context is a real directory
		// (e.g. in tests or non-standard setups).
		info, statErr := os.Stat(linkPath)
		if statErr != nil || !info.IsDir() {
			return ""
		}
		return linkPath
	}
	return resolved
}

type diskFile struct {
	Path        string
	Body        string
	Fingerprint string
	// ProjectPath is the directory the file was found under, used for filtering.
	ProjectPath string
	ProjectID   string
	OrgID       string
	// explicitType overrides classifyFileType when non-empty.
	explicitType fileType
	Source       string
	Scope        string
	Slug         string
	Title        string
	Status       string
	TaskID       string
	TaskTitle    string
	DocumentType string
}

func (f diskFile) row(indexedAt int64) memoryFile {
	fileType := f.explicitType
	if fileType == "" {
		fileType = classifyFileType(f.Path, f.ProjectPath)
	}
	return memoryFile{
		Path: f.Path, ProjectPath: f.ProjectPath, ProjectID: f.ProjectID, OrgID: f.OrgID, Source: f.Source,
		Scope: f.Scope, Slug: f.Slug, Title: f.Title, Status: f.Status, Type: fileType, TaskID: f.TaskID,
		TaskTitle: f.TaskTitle, DocumentType: f.DocumentType, Body: f.Body, Fingerprint: f.Fingerprint,
		IndexedAt: indexedAt,
	}
}

// ReconcileInput lists everything the index covers. The entry directories of
// projects come from the workspaces; EntryDirs adds the user and org ones.
type ReconcileInput struct {
	Workspaces   []WorkspaceRef
	TaskContexts []TaskContextRef
	EntryDirs    []EntryDir
	// SkipContextEntries leaves out the memory/ directories of the
	// workspaces' context roots: a sandbox keeps its project entries in
	// EntryDirs.
	SkipContextEntries bool
}

// ReconcileResult counts the changed rows. Invalid lists the entry files that
// break the entry format; they are left out of the index.
type ReconcileResult struct {
	Inserted int
	Updated  int
	Deleted  int
	Invalid  []error
}

func scanSources(in ReconcileInput) ([]diskFile, []error, error) {
	var files []diskFile
	var invalid []error
	for _, ref := range in.Workspaces {
		contextRoot := ResolveContextRoot(ref.WorktreePath)
		if contextRoot == "" {
			continue
		}
		if docs, err := scanContextDir(contextRoot, ref.ProjectID); err == nil {
			files = append(files, docs...)
		}
		if !in.SkipContextEntries {
			entries, problems := scanEntryDir(ProjectEntryDir(contextRoot, ref.ProjectID))
			files, invalid = append(files, entries...), append(invalid, problems...)
		}
	}
	for _, dir := range in.EntryDirs {
		entries, problems := scanEntryDir(dir)
		files, invalid = append(files, entries...), append(invalid, problems...)
	}
	taskFiles, err := scanTaskContexts(in.TaskContexts)
	if err != nil {
		return nil, nil, err
	}
	return append(files, taskFiles...), invalid, nil
}

// scanContextDir reads the documents of a context root. The entry and task
// context directories are scanned on their own.
func scanContextDir(contextRoot string, projectID string) ([]diskFile, error) {
	var files []diskFile
	skipped := map[string]bool{
		filepath.Join(filepath.Clean(contextRoot), taskContextDirectory): true,
		filepath.Join(filepath.Clean(contextRoot), EntryDirName):         true,
	}
	err := filepath.WalkDir(contextRoot, func(path string, item os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		if item.IsDir() {
			// Also skip nested .my-context duplicates under the canonical context root.
			if skipped[filepath.Clean(path)] || item.Name() == config.ContextDirName && path != contextRoot {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(item.Name(), ".md") {
			return nil
		}
		body, readErr := os.ReadFile(path)
		if readErr != nil {
			return nil
		}
		files = append(files, diskFile{
			Path: path, Body: string(body), Fingerprint: fingerprint(body), ProjectPath: contextRoot,
			ProjectID: projectID, Source: SourceDoc,
		})
		return nil
	})
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, fmt.Errorf("walk context dir %s: %w", contextRoot, err)
	}
	return files, nil
}

func fingerprint(body []byte) string {
	sum := sha256.Sum256(body)
	return fmt.Sprintf("%x", sum[:8])
}

// Reconcile makes the index match the files of in: it adds and refreshes
// rows for files on disk and deletes rows of files that are gone.
func (db *DB) Reconcile(in ReconcileInput) (ReconcileResult, error) {
	diskFiles, invalid, err := scanSources(in)
	if err != nil {
		return ReconcileResult{}, err
	}
	dbPaths, err := db.AllPaths()
	if err != nil {
		return ReconcileResult{}, fmt.Errorf("read db paths: %w", err)
	}
	result, diskPaths, err := db.reconcileDiskFiles(diskFiles)
	result.Invalid = invalid
	if err != nil {
		return result, err
	}
	if err := db.deleteMissingFiles(dbPaths, diskPaths, &result); err != nil {
		return result, err
	}
	return result, nil
}

func (db *DB) reconcileDiskFiles(files []diskFile) (ReconcileResult, map[string]bool, error) {
	result := ReconcileResult{}
	diskPaths := make(map[string]bool, len(files))
	now := time.Now().Unix()
	for _, candidate := range files {
		diskPaths[candidate.Path] = true
		wasFound, wasChanged, err := db.reconcileDiskFile(candidate, now)
		if err != nil {
			return result, diskPaths, err
		}
		if wasChanged && wasFound {
			result.Updated++
		} else if wasChanged {
			result.Inserted++
		}
	}
	return result, diskPaths, nil
}

func (db *DB) reconcileDiskFile(candidate diskFile, indexedAt int64) (bool, bool, error) {
	existing, wasFound, err := db.GetByPath(candidate.Path)
	if err != nil {
		return false, false, fmt.Errorf("get db file %s: %w", candidate.Path, err)
	}
	if wasFound && isUnchanged(existing, candidate) {
		return true, false, nil
	}
	if err := db.UpsertFile(candidate.row(indexedAt)); err != nil {
		return wasFound, false, fmt.Errorf("upsert %s: %w", candidate.Path, err)
	}
	return wasFound, true, nil
}

func (db *DB) deleteMissingFiles(dbPaths []string, diskPaths map[string]bool, result *ReconcileResult) error {
	for _, dbPath := range dbPaths {
		if diskPaths[dbPath] {
			continue
		}
		if err := db.DeleteByPath(dbPath); err != nil {
			return fmt.Errorf("delete db %s: %w", dbPath, err)
		}
		result.Deleted++
	}
	return nil
}

// isUnchanged compares what a file's content and location decide; the
// fingerprint covers everything parsed from the content.
func isUnchanged(existing memoryFile, disk diskFile) bool {
	return existing.Fingerprint == disk.Fingerprint && existing.ProjectPath == disk.ProjectPath &&
		existing.ProjectID == disk.ProjectID && existing.OrgID == disk.OrgID && existing.Scope == disk.Scope &&
		existing.Source == disk.Source && existing.TaskID == disk.TaskID &&
		existing.TaskTitle == disk.TaskTitle && existing.DocumentType == disk.DocumentType
}

// IndexFileOnDisk indexes or removes a single document.
// contextRoot is the canonical context directory resolved via EvalSymlinks;
// the caller derives it from ResolveContextRoot(worktreePath).
func (db *DB) IndexFileOnDisk(filePath string, contextRoot string, projectID string) error {
	body, err := os.ReadFile(filePath)
	if err != nil {
		if os.IsNotExist(err) {
			return db.DeleteByPath(filePath)
		}
		return fmt.Errorf("read file %s: %w", filePath, err)
	}
	return db.UpsertFile(diskFile{
		Path: filePath, Body: string(body), Fingerprint: fingerprint(body), ProjectPath: contextRoot,
		ProjectID: projectID, Source: SourceDoc,
	}.row(time.Now().Unix()))
}
