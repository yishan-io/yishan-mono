package files

import (
	"fmt"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/apperror"
)

func (s *Service) Read(root string, path string) (string, error) {
	fullPath, err := safeJoin(root, path, false)
	if err != nil {
		return "", err
	}

	info, err := os.Stat(fullPath)
	if err != nil {
		return "", err
	}
	if info.Size() > maxReadBytes {
		return "", apperror.New(apperror.InvalidParams, fmt.Sprintf("file exceeds %d byte read limit", maxReadBytes))
	}

	b, err := os.ReadFile(fullPath)
	if err != nil {
		return "", err
	}

	return string(b), nil
}

func (s *Service) Stat(root string, path string) (Entry, error) {
	fullPath, err := safeJoin(root, path, false)
	if err != nil {
		return Entry{}, err
	}

	info, err := os.Stat(fullPath)
	if err != nil {
		return Entry{}, err
	}

	relPath, err := filepath.Rel(root, fullPath)
	if err != nil {
		return Entry{}, err
	}

	return Entry{
		Path:       filepath.ToSlash(relPath),
		Name:       filepath.Base(fullPath),
		IsDir:      info.IsDir(),
		Size:       info.Size(),
		Mode:       uint32(info.Mode()),
		ModifiedAt: formatModifiedAt(info),
	}, nil
}
