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

type Entry struct {
	Path       string `json:"path"`
	Name       string `json:"name"`
	IsDir      bool   `json:"isDir"`
	IsIgnored  bool   `json:"isIgnored"`
	Size       int64  `json:"size"`
	Mode       uint32 `json:"mode"`
	ModifiedAt string `json:"modifiedAt"`
}

// FS lists, reads, writes, searches, and diffs files under workspace roots.
// It caches directory listings per root until the watcher or a write
// invalidates them.
type FS struct {
	mergeListing          func(context.Context, string, string, []Entry) ([]Entry, error)
	gitCommand            func(context.Context, ...string) (*exec.Cmd, bool)
	walkDir               func(string, fs.WalkDirFunc) error
	gitMarkerStat         func(string) (bool, error)
	mu                    sync.Mutex
	cache                 cacheStore
	cacheGenerationByRoot map[string]uint64
	recursiveScans        map[recursiveScanKey]*recursiveScan
}

// NewFS returns an FS. merge, when not nil, merges entries into recursive
// listings before ignore marking and caching.
func NewFS(
	merge func(ctx context.Context, root, path string, entries []Entry) ([]Entry, error),
) *FS {
	return &FS{
		mergeListing:          merge,
		cache:                 newCacheStore(),
		cacheGenerationByRoot: make(map[string]uint64),
		recursiveScans:        make(map[recursiveScanKey]*recursiveScan),
	}
}

func (f *FS) cachedDirectoryEntries(root string, path string) ([]Entry, bool, uint64) {
	return f.cachedCanonicalDirectoryEntries(canonicalListingRoot(root), path)
}

func (f *FS) cachedCanonicalDirectoryEntries(root string, path string) ([]Entry, bool, uint64) {
	f.mu.Lock()
	defer f.mu.Unlock()
	entries, isCached := f.cache.getDirectory(root, path)
	return entries, isCached, f.cacheGenerationByRoot[root]
}

func (f *FS) storeCachedDirectoryEntries(root string, path string, entries []Entry, generation uint64) {
	f.storeCanonicalDirectoryEntries(canonicalListingRoot(root), path, entries, generation)
}

func (f *FS) storeCanonicalDirectoryEntries(root string, path string, entries []Entry, generation uint64) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.cacheGenerationByRoot[root] != generation {
		return
	}
	f.cache.storeDirectory(root, path, entries)
}

func (f *FS) InvalidateWorkspacePaths(root string, paths []string) {
	root = canonicalListingRoot(root)
	f.mu.Lock()
	defer f.mu.Unlock()
	f.cacheGenerationByRoot[root]++
	f.cache.invalidatePaths(root, paths)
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
	return filepath.EvalSymlinks(filepath.Join(root, ContextLinkName()))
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
	return len(parts) > 0 && parts[0] == ContextLinkName()
}

func safeJoinOptional(root string, p string, allowMissingLeaf bool) (string, error) {
	if p == "" {
		return filepath.Clean(root), nil
	}
	return safeJoin(root, p, allowMissingLeaf)
}

func containsGitMetadataPath(path string) bool {
	return slices.Contains(strings.Split(filepath.ToSlash(filepath.Clean(path)), "/"), ".git")
}
