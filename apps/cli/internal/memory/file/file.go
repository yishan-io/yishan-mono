// Package file reads project memory files.
package file

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/platform/config"
)

var (
	// ErrUnsafePath indicates a memory path cannot be trusted for filesystem access.
	ErrUnsafePath = errors.New("unsafe memory path")
	// ErrNotFound indicates a requested memory file does not exist.
	ErrNotFound = errors.New("memory file not found")
)

// ResolveProjectRoot resolves the project root a memory command operates on. An
// explicit root wins; otherwise the working directory walks up to the nearest
// ancestor carrying .my-context or .git.
func ResolveProjectRoot(projectRoot string, workingDirectory string) (string, error) {
	root := projectRoot
	if root == "" {
		if workingDirectory == "" {
			return "", fmt.Errorf("%w: project root is required", ErrUnsafePath)
		}
		root = findProjectRoot(workingDirectory)
	}
	absoluteRoot, err := filepath.Abs(root)
	if err != nil {
		return "", fmt.Errorf("resolve project root: %w", err)
	}
	if filepath.Base(absoluteRoot) == config.ContextDirName() {
		return "", fmt.Errorf("%w: project root must be the parent of %s, not the directory itself",
			ErrUnsafePath, config.ContextDirName())
	}
	if isUnderYishanStore(absoluteRoot) {
		return "", fmt.Errorf("%w: project root must not be a Yishan context or memory directory", ErrUnsafePath)
	}
	return absoluteRoot, nil
}

// ResolveProjectMemoryRoot resolves the canonical .my-context directory of a
// project root, following the project's legitimate context symlink.
func ResolveProjectMemoryRoot(projectRoot string) (string, error) {
	memoryRoot, err := filepath.EvalSymlinks(filepath.Join(projectRoot, config.ContextDirName()))
	if err != nil {
		return "", fmt.Errorf("resolve %s: %w", config.ContextDirName(), err)
	}
	info, err := os.Stat(memoryRoot)
	if err != nil {
		return "", fmt.Errorf("stat project memory root: %w", err)
	}
	if !info.IsDir() {
		return "", fmt.Errorf("%w: project memory root is not a directory", ErrUnsafePath)
	}
	return memoryRoot, nil
}

// Read reads one file inside the resolved memory root. The relative
// path must stay inside the root and must not resolve through a symlink.
func Read(memoryRoot string, relativePath string) (string, error) {
	path, err := resolveMemoryPath(memoryRoot, relativePath)
	if err != nil {
		return "", err
	}
	content, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return "", fmt.Errorf("%s: %w", relativePath, ErrNotFound)
	}
	if err != nil {
		return "", fmt.Errorf("read memory file: %w", err)
	}
	return string(content), nil
}

func resolveMemoryPath(memoryRoot string, relativePath string) (string, error) {
	if relativePath == "" || filepath.IsAbs(relativePath) || strings.ContainsRune(relativePath, 0) {
		return "", fmt.Errorf(
			"%w: memory path must be relative to %s",
			ErrUnsafePath,
			config.ContextDirName(),
		)
	}
	path := filepath.Join(memoryRoot, filepath.Clean(relativePath))
	relative, err := filepath.Rel(memoryRoot, path)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("%w: memory path must stay inside %s", ErrUnsafePath, config.ContextDirName())
	}
	if err := assertNoSymlinkAncestors(memoryRoot, path); err != nil {
		return "", err
	}
	return path, nil
}

// assertNoSymlinkAncestors rejects symlinked directories or files below the
// resolved memory root, so a checked-in symlink cannot escape the root.
func assertNoSymlinkAncestors(memoryRoot string, path string) error {
	relative, err := filepath.Rel(memoryRoot, path)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUnsafePath, err)
	}
	current := memoryRoot
	for segment := range strings.SplitSeq(relative, string(filepath.Separator)) {
		current = filepath.Join(current, segment)
		info, statErr := os.Lstat(current)
		if errors.Is(statErr, os.ErrNotExist) {
			return nil
		}
		if statErr != nil {
			return fmt.Errorf("inspect memory path: %w", statErr)
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("%w: %s must not be a symbolic link", ErrUnsafePath, current)
		}
	}
	return nil
}

func findProjectRoot(startDirectory string) string {
	current, err := filepath.Abs(startDirectory)
	if err != nil {
		return startDirectory
	}
	for {
		if pathExists(filepath.Join(current, config.ContextDirName())) ||
			pathExists(filepath.Join(current, ".git")) {
			return current
		}
		parent := filepath.Dir(current)
		if parent == current {
			return current
		}
		current = parent
	}
}

func pathExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// isUnderYishanStore rejects the Yishan context and memory stores as project
// roots; the real project root is the worktree that links its .my-context.
func isUnderYishanStore(projectRoot string) bool {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return false
	}
	for _, subdirectory := range []string{"contexts", "memory"} {
		storeRoot := filepath.Join(yishanHome, subdirectory)
		relative, relErr := filepath.Rel(storeRoot, projectRoot)
		if relErr == nil && relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
			return true
		}
	}
	return false
}
