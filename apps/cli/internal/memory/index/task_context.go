package index

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const taskContextDirectory = "task-context"

var taskContextDocuments = map[string]string{
	"plan.md": "plan", "notes.md": "notes", "outcome.md": "outcome",
}

// TaskContextRef registers one Local Task context root for Memory indexing.
type TaskContextRef struct {
	Directory string
	TaskID    string
	TaskTitle string
	ProjectID string
}

func CanonicalTaskContextRoot(root string) string {
	cleaned := filepath.Clean(root)
	resolved, err := filepath.EvalSymlinks(cleaned)
	if err == nil {
		return filepath.Clean(resolved)
	}
	existing := cleaned
	missing := make([]string, 0)
	for {
		parent := filepath.Dir(existing)
		if parent == existing {
			return cleaned
		}
		missing = append(missing, filepath.Base(existing))
		existing = parent
		resolved, err = filepath.EvalSymlinks(existing)
		if err == nil {
			break
		}
	}
	for index := len(missing) - 1; index >= 0; index-- {
		resolved = filepath.Join(resolved, missing[index])
	}
	return filepath.Clean(resolved)
}

func scanTaskContexts(refs []TaskContextRef) ([]diskFile, error) {
	files := make([]diskFile, 0, len(refs)*len(taskContextDocuments))
	for _, ref := range refs {
		for fileName, documentType := range taskContextDocuments {
			taskFile, err := readTaskContextFile(ref, fileName, documentType)
			if err != nil {
				return nil, err
			}
			if taskFile.Path != "" {
				files = append(files, taskFile)
			}
		}
	}
	return files, nil
}

func readTaskContextFile(ref TaskContextRef, fileName string, documentType string) (diskFile, error) {
	path := filepath.Join(ref.Directory, fileName)
	body, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return diskFile{}, nil
	}
	if err != nil {
		return diskFile{}, fmt.Errorf("read task context file %s: %w", path, err)
	}
	return diskFile{
		Path: path, Body: string(body), Fingerprint: fingerprint(body),
		ProjectPath: ref.Directory, ProjectID: ref.ProjectID, explicitType: FileTypeTaskContext,
		Source: SourceTaskContext, TaskID: ref.TaskID, TaskTitle: ref.TaskTitle, DocumentType: documentType,
	}, nil
}

func IsTopLevelTaskContextPath(path string, contextRoot string) bool {
	if strings.TrimSpace(contextRoot) == "" {
		return false
	}
	taskRoot := filepath.Join(CanonicalTaskContextRoot(contextRoot), taskContextDirectory)
	relative, err := filepath.Rel(taskRoot, CanonicalTaskContextRoot(path))
	return err == nil && relative != ".." && !filepath.IsAbs(relative) &&
		!strings.HasPrefix(relative, ".."+string(filepath.Separator))
}

func IsSupportedTaskContextPath(path string, root string) (string, bool) {
	path = CanonicalTaskContextRoot(path)
	if filepath.Dir(path) != filepath.Clean(root) {
		return "", false
	}
	documentType, ok := taskContextDocuments[filepath.Base(path)]
	return documentType, ok
}

// PurgeUnregisteredTaskContexts deletes indexed documents outside the supplied roots.
func (db *DB) PurgeUnregisteredTaskContexts(refs []TaskContextRef) error {
	paths := make([]string, 0, len(refs)*len(taskContextDocuments)*2)
	for _, ref := range refs {
		cleanRoot := filepath.Clean(ref.Directory)
		canonicalRoot := CanonicalTaskContextRoot(ref.Directory)
		for fileName := range taskContextDocuments {
			paths = append(paths, filepath.Join(cleanRoot, fileName))
			if canonicalRoot != cleanRoot {
				paths = append(paths, filepath.Join(canonicalRoot, fileName))
			}
		}
	}
	if err := db.DeleteTaskContextsNotIn(paths); err != nil {
		return fmt.Errorf("purge unregistered task contexts: %w", err)
	}
	return nil
}

// IndexTaskContextFileOnDisk refreshes one supported registered Task Context document.
func (db *DB) IndexTaskContextFileOnDisk(path string, ref TaskContextRef, documentType string) error {
	taskFile, err := readTaskContextFile(ref, filepath.Base(path), documentType)
	if err != nil {
		return err
	}
	if taskFile.Path == "" {
		return db.DeleteByPath(path)
	}
	return db.UpsertFile(memoryFile{
		Path: taskFile.Path, ProjectPath: taskFile.ProjectPath, ProjectID: taskFile.ProjectID,
		Type: taskFile.explicitType, Source: taskFile.Source, TaskID: taskFile.TaskID,
		TaskTitle: taskFile.TaskTitle, DocumentType: taskFile.DocumentType, Body: taskFile.Body,
		Fingerprint: taskFile.Fingerprint, IndexedAt: time.Now().Unix(),
	})
}
