package files

import (
	"context"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"yishan/apps/cli/internal/apperror"
)

const (
	maxReadBytes          = 2 * 1024 * 1024
	maxDiffFileBytes      = 512 * 1024
	gitGutterDiffDebounce = 150
)

type FileEntry struct {
	Path       string `json:"path"`
	Name       string `json:"name"`
	IsDir      bool   `json:"isDir"`
	IsIgnored  bool   `json:"isIgnored"`
	Size       int64  `json:"size"`
	Mode       uint32 `json:"mode"`
	ModifiedAt string `json:"modifiedAt"`
}

type FileService struct {
	mergeListing          func(context.Context, string, string, []FileEntry) ([]FileEntry, error)
	gitCommand            func(context.Context, ...string) (*exec.Cmd, bool)
	walkDir               func(string, fs.WalkDirFunc) error
	gitMarkerStat         func(string) (bool, error)
	mu                    sync.Mutex
	cache                 fileCacheStore
	cacheGenerationByRoot map[string]uint64
	recursiveScans        map[recursiveScanKey]*recursiveScan
}

func NewFileService() *FileService {
	return NewFileServiceWithListingHook(nil)
}

// NewFileServiceWithListingHook lets callers merge entries into recursive listings
// before ignore marking and caching. A nil hook leaves entries unchanged.
func NewFileServiceWithListingHook(
	merge func(ctx context.Context, root, path string, entries []FileEntry) ([]FileEntry, error),
) *FileService {
	return &FileService{
		mergeListing:          merge,
		cache:                 newFileCacheStore(),
		cacheGenerationByRoot: make(map[string]uint64),
		recursiveScans:        make(map[recursiveScanKey]*recursiveScan),
	}
}

func (s *FileService) cachedDirectoryEntries(root string, path string) ([]FileEntry, bool, uint64) {
	return s.cachedCanonicalDirectoryEntries(canonicalListingRoot(root), path)
}

func (s *FileService) cachedCanonicalDirectoryEntries(root string, path string) ([]FileEntry, bool, uint64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, isCached := s.cache.getDirectory(root, path)
	return entries, isCached, s.cacheGenerationByRoot[root]
}

func (s *FileService) storeCachedDirectoryEntries(root string, path string, entries []FileEntry, generation uint64) {
	s.storeCanonicalDirectoryEntries(canonicalListingRoot(root), path, entries, generation)
}

func (s *FileService) storeCanonicalDirectoryEntries(root string, path string, entries []FileEntry, generation uint64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cacheGenerationByRoot[root] != generation {
		return
	}
	s.cache.storeDirectory(root, path, entries)
}

func (s *FileService) InvalidateWorkspacePaths(root string, paths []string) {
	root = canonicalListingRoot(root)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cacheGenerationByRoot[root]++
	s.cache.invalidatePaths(root, paths)
}

func formatModifiedAt(info os.FileInfo) string {
	return info.ModTime().UTC().Format(time.RFC3339)
}

func safeJoin(root string, p string, allowMissingLeaf bool) (string, error) {
	if p == "" {
		return "", apperror.New(apperror.InvalidParams, "path is required")
	}

	if containsGitMetadataPath(p) {
		return "", apperror.New(apperror.PathRestricted, "path points to ignored git metadata")
	}

	candidate := filepath.Join(root, p)
	full, err := filepath.Abs(candidate)
	if err != nil {
		return "", err
	}

	cleanRoot := filepath.Clean(root)
	resolvedRoot, resolveRootErr := filepath.EvalSymlinks(cleanRoot)
	if resolveRootErr != nil {
		resolvedRoot = cleanRoot
	}
	rel, err := filepath.Rel(cleanRoot, full)
	if err != nil {
		return "", err
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", apperror.New(apperror.PathRestricted, "path escapes workspace root")
	}

	resolvedAncestor, err := resolveExistingAncestor(full, allowMissingLeaf)
	if err != nil {
		return "", err
	}
	if isWithinResolvedRoot(resolvedAncestor, resolvedRoot) {
		return full, nil
	}
	if usesContextLinkPath(p) {
		contextTarget, contextErr := resolveContextTarget(cleanRoot)
		if contextErr == nil && isWithinResolvedRoot(resolvedAncestor, contextTarget) {
			return full, nil
		}
	}
	return "", apperror.New(apperror.PathRestricted, "path escapes workspace root")
}

func resolveExistingAncestor(fullPath string, allowMissingLeaf bool) (string, error) {
	currentPath := fullPath
	if allowMissingLeaf {
		currentPath = filepath.Dir(fullPath)
	}
	for {
		resolvedPath, err := filepath.EvalSymlinks(currentPath)
		if err == nil {
			return filepath.Clean(resolvedPath), nil
		}
		if !os.IsNotExist(err) {
			return "", err
		}
		parentPath := filepath.Dir(currentPath)
		if parentPath == currentPath {
			return "", err
		}
		currentPath = parentPath
	}
}

func resolveContextTarget(root string) (string, error) {
	return filepath.EvalSymlinks(filepath.Join(root, ContextLinkName))
}

func isWithinResolvedRoot(path string, root string) bool {
	cleanPath := filepath.Clean(path)
	cleanRoot := filepath.Clean(root)
	if cleanPath == cleanRoot {
		return true
	}
	return strings.HasPrefix(cleanPath, cleanRoot+string(filepath.Separator))
}

func usesContextLinkPath(path string) bool {
	parts := strings.Split(filepath.ToSlash(filepath.Clean(path)), "/")
	return len(parts) > 0 && parts[0] == ContextLinkName
}

func safeJoinOptional(root string, p string, allowMissingLeaf bool) (string, error) {
	if strings.TrimSpace(p) == "" {
		return filepath.Clean(root), nil
	}
	return safeJoin(root, p, allowMissingLeaf)
}

func containsGitMetadataPath(path string) bool {
	return slices.Contains(strings.Split(filepath.ToSlash(filepath.Clean(path)), "/"), ".git")
}
