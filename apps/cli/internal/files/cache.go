package files

import (
	"strings"

	"yishan/apps/cli/internal/events"
)

// SubscribeToWorkspaceChanges invalidates cached listings before calling onChanged.
// The caller owns the subscription and must unsubscribe when it stops.
func (s *Service) SubscribeToWorkspaceChanges(
	hub *eventbus.Hub, onChanged func(worktreePath string, changedPaths []string),
) uint64 {
	id, events := hub.Subscribe()
	go s.consumeWorkspaceChanges(events, onChanged)
	return id
}

func (s *Service) consumeWorkspaceChanges(
	events <-chan eventbus.Event, onChanged func(worktreePath string, changedPaths []string),
) {
	for event := range events {
		if event.Topic != eventbus.TopicWorkspaceFilesChanged {
			continue
		}
		payload, ok := event.Payload.(map[string]any)
		if !ok {
			continue
		}
		worktreePath, _ := payload["workspaceWorktreePath"].(string)
		changedPaths, _ := payload["changedRelativePaths"].([]string)
		if worktreePath == "" {
			continue
		}
		if len(changedPaths) == 0 {
			s.InvalidateWorkspacePaths(worktreePath, []string{""})
			continue
		}
		s.InvalidateWorkspacePaths(worktreePath, changedPaths)
		if onChanged != nil {
			onChanged(worktreePath, changedPaths)
		}
	}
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
	return strings.Trim(strings.ReplaceAll(strings.TrimSpace(path), "\\", "/"), "/")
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
