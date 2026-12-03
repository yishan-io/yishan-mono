package files

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/apperror"
)

// Write stores content at path and replaces a file that exists.
func (f *FS) Write(root string, path string, content string, mode uint32) (int, error) {
	return f.write(root, path, content, mode, os.O_TRUNC)
}

// Create stores content at path and fails when something exists there.
func (f *FS) Create(root string, path string, content string, mode uint32) (int, error) {
	written, err := f.write(root, path, content, mode, os.O_EXCL)
	if errors.Is(err, fs.ErrExist) {
		return 0, alreadyExists(path)
	}
	return written, err
}

func (f *FS) write(root string, path string, content string, mode uint32, flag int) (int, error) {
	fullPath, err := safeJoin(root, path, true)
	if err != nil {
		return 0, err
	}

	permission := os.FileMode(0o644)
	if mode != 0 {
		permission = os.FileMode(mode)
	}

	if err := os.MkdirAll(filepath.Dir(fullPath), 0o755); err != nil {
		return 0, err
	}
	file, err := os.OpenFile(fullPath, os.O_WRONLY|os.O_CREATE|flag, permission)
	if err != nil {
		return 0, err
	}
	_, writeErr := file.WriteString(content)
	if err := errors.Join(writeErr, file.Close()); err != nil {
		return 0, err
	}
	f.InvalidateWorkspacePaths(root, []string{path})

	return len(content), nil
}

func alreadyExists(path string) error {
	return apperror.New(apperror.InvalidParams, fmt.Sprintf("%q already exists", filepath.ToSlash(path)))
}

func (f *FS) Delete(root string, path string, recursive bool) error {
	fullPath, err := safeJoin(root, path, true)
	if err != nil {
		return err
	}

	if recursive {
		if err := os.RemoveAll(fullPath); err != nil {
			return err
		}
		f.InvalidateWorkspacePaths(root, []string{path})
		return nil
	}

	if err := os.Remove(fullPath); err != nil {
		return err
	}
	f.InvalidateWorkspacePaths(root, []string{path})

	return nil
}

// Move renames an entry and fails when another one exists at the target.
func (f *FS) Move(root string, fromPath string, toPath string) error {
	fromFullPath, err := safeJoin(root, fromPath, false)
	if err != nil {
		return err
	}
	toFullPath, err := safeJoin(root, toPath, true)
	if err != nil {
		return err
	}

	if err := ensureMoveTargetFree(fromFullPath, toFullPath, toPath); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(toFullPath), 0o755); err != nil {
		return err
	}
	if err := os.Rename(fromFullPath, toFullPath); err != nil {
		return err
	}
	f.InvalidateWorkspacePaths(root, []string{fromPath, toPath})

	return nil
}

// ensureMoveTargetFree rejects an existing target, because a rename would
// replace it. The source itself may be there: a change of case on a
// case-insensitive file system.
func ensureMoveTargetFree(fromFullPath, toFullPath, toPath string) error {
	target, err := os.Lstat(toFullPath)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	source, err := os.Lstat(fromFullPath)
	if err != nil {
		return err
	}
	if os.SameFile(source, target) {
		return nil
	}
	return alreadyExists(toPath)
}

func (f *FS) Mkdir(root string, path string, parents bool, mode uint32) error {
	fullPath, err := safeJoin(root, path, true)
	if err != nil {
		return err
	}

	permission := os.FileMode(0o755)
	if mode != 0 {
		permission = os.FileMode(mode)
	}

	if parents {
		if err := os.MkdirAll(fullPath, permission); err != nil {
			return err
		}
	} else {
		err := os.Mkdir(fullPath, permission)
		if errors.Is(err, fs.ErrExist) {
			return alreadyExists(path)
		}
		if err != nil {
			return err
		}
	}
	f.InvalidateWorkspacePaths(root, []string{path})

	return nil
}
