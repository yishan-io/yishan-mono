package files

import (
	"strings"

	"yishan/apps/cli/internal/files/watch"
)

// InvalidateWatched drops cached listings under the changed paths of a watch
// event. An empty path list drops the whole root.
func (s *Service) InvalidateWatched(event watch.FilesChanged) {
	paths := event.Paths
	if len(paths) == 0 {
		paths = []string{""}
	}
	s.InvalidateWorkspacePaths(event.Root, paths)
}

type workspaceFileCache struct {
	directories map[string][]Entry
}

type cacheStore struct {
	workspaces map[string]workspaceFileCache
}

func newCacheStore() cacheStore {
	return cacheStore{workspaces: make(map[string]workspaceFileCache)}
}

func (s *cacheStore) getDirectory(root string, path string) ([]Entry, bool) {
	workspaceCache, ok := s.workspaces[root]
	if !ok {
		return nil, false
	}
	entries, ok := workspaceCache.directories[normalizeCachePath(path)]
	if !ok {
		return nil, false
	}
	return cloneEntries(entries), true
}

func (s *cacheStore) storeDirectory(root string, path string, entries []Entry) {
	workspaceCache := s.workspaces[root]
	if workspaceCache.directories == nil {
		workspaceCache.directories = make(map[string][]Entry)
	}
	workspaceCache.directories[normalizeCachePath(path)] = cloneEntries(entries)
	s.workspaces[root] = workspaceCache
}

func (s *cacheStore) invalidatePaths(root string, paths []string) {
	workspaceCache, ok := s.workspaces[root]
	if !ok {
		return
	}
	for _, path := range paths {
		normalizedPath := normalizeCachePath(path)
		if normalizedPath == "" {
			delete(s.workspaces, root)
			return
		}
		prefix := normalizedPath + "/"
		for cachedPath := range workspaceCache.directories {
			if cachedPath == normalizedPath || strings.HasPrefix(cachedPath, prefix) {
				delete(workspaceCache.directories, cachedPath)
			}
		}
		delete(workspaceCache.directories, parentCachePath(normalizedPath))
	}
	if len(workspaceCache.directories) == 0 {
		delete(s.workspaces, root)
		return
	}
	s.workspaces[root] = workspaceCache
}

func normalizeCachePath(path string) string {
	return strings.Trim(strings.ReplaceAll(path, "\\", "/"), "/")
}

func parentCachePath(path string) string {
	normalizedPath := normalizeCachePath(path)
	separatorIndex := strings.LastIndex(normalizedPath, "/")
	if separatorIndex < 0 {
		return ""
	}
	return normalizedPath[:separatorIndex]
}

func cloneEntries(entries []Entry) []Entry {
	return append([]Entry(nil), entries...)
}
