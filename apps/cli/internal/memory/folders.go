package memory

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/platform/config"
)

// Linked folders are markdown folders outside Yishan, such as an Obsidian
// vault, that the user links to the user scope or to a project. Their
// documents are indexed for search and read, and never written.

// The folder lists live in the account's preferences table.
const foldersPreferenceKey = "memory.folders"

const (
	// maxLinkedFolders bounds the folders of one scope.
	maxLinkedFolders = 20
	// folderSyncInterval is how stale the folder documents can get before a
	// search syncs them again; no watcher follows linked folders.
	folderSyncInterval = 30 * time.Second
)

// ErrInvalidFolder marks a folder that cannot be linked.
var ErrInvalidFolder = apperror.NewSentinel(apperror.InvalidParams, "invalid memory folder")

// storedFolders is the stored folder lists: the user's, and each project's
// by project id.
type storedFolders struct {
	User     []string            `json:"user,omitempty"`
	Projects map[string][]string `json:"projects,omitempty"`
}

func (f storedFolders) refs() []index.FolderRef {
	refs := make([]index.FolderRef, 0, len(f.User))
	for _, dir := range f.User {
		refs = append(refs, index.FolderRef{Dir: dir, User: true})
	}
	for _, projectID := range sortedKeys(f.Projects) {
		for _, dir := range f.Projects[projectID] {
			refs = append(refs, index.FolderRef{Dir: dir, ProjectID: projectID})
		}
	}
	return refs
}

func (f storedFolders) with(t Target, dirs []string) storedFolders {
	next := storedFolders{User: f.User, Projects: map[string][]string{}}
	for projectID, list := range f.Projects {
		next.Projects[projectID] = list
	}
	if t.Scope == ScopeUser {
		next.User = dirs
	} else if len(dirs) == 0 {
		delete(next.Projects, t.ProjectID)
	} else {
		next.Projects[t.ProjectID] = dirs
	}
	return next
}

// FolderView is a linked folder as settings show it: Files is the number of
// documents indexed from it, and Problem, when set, why it is not indexed in
// full (see the index.Folder* problems).
type FolderView struct {
	Scope     Scope  `json:"scope"`
	ProjectID string `json:"projectId,omitempty"`
	Path      string `json:"path"`
	Files     int    `json:"files"`
	Problem   string `json:"problem,omitempty"`
}

// loadFolders reads the stored folder lists; a missing or unreadable value
// means none.
func (s *Service) loadFolders(ctx context.Context) {
	if s.preferences == nil {
		return
	}
	pref, err := s.preferences.Get(ctx, configPreferenceScope, foldersPreferenceKey)
	if err != nil || !pref.Found {
		if err != nil {
			log.Warn().Err(err).Msg("read memory folders; none linked")
		}
		return
	}
	var stored storedFolders
	if err := json.Unmarshal(pref.Value, &stored); err != nil {
		log.Warn().Err(err).Msg("decode memory folders; none linked")
		return
	}
	s.folders = stored
}

// Folders lists the linked folders with what the last sync found, syncing
// first when none ran yet.
func (s *Service) Folders() []FolderView {
	s.foldersMu.Lock()
	synced := s.folderStatus != nil
	s.foldersMu.Unlock()
	if !synced {
		s.SyncFolders()
	}
	s.foldersMu.Lock()
	defer s.foldersMu.Unlock()
	views := make([]FolderView, 0)
	for _, ref := range s.folders.refs() {
		view := FolderView{Scope: ScopeProject, ProjectID: ref.ProjectID, Path: ref.Dir}
		if ref.User {
			view.Scope = ScopeUser
		}
		status := s.folderStatus[ref.Dir]
		view.Files, view.Problem = status.Files, status.Problem
		views = append(views, view)
	}
	return views
}

// SetFolders replaces the folders linked to t, then syncs the index with
// them. Each path must be absolute and outside the Yishan home, and must not
// overlap a folder linked anywhere else.
func (s *Service) SetFolders(ctx context.Context, t Target, paths []string) ([]FolderView, error) {
	if err := s.checkFolderTarget(ctx, t); err != nil {
		return nil, err
	}
	dirs, err := cleanFolders(paths)
	if err != nil {
		return nil, err
	}
	s.foldersMu.Lock()
	next := s.folders.with(t, dirs)
	if err := checkOverlaps(next.refs()); err != nil {
		s.foldersMu.Unlock()
		return nil, err
	}
	if err := s.saveFolders(ctx, next); err != nil {
		s.foldersMu.Unlock()
		return nil, err
	}
	s.folders = next
	s.foldersMu.Unlock()
	s.SyncFolders()
	return s.Folders(), nil
}

func (s *Service) checkFolderTarget(ctx context.Context, t Target) error {
	switch t.Scope {
	case ScopeUser:
		return nil
	case ScopeProject:
		_, err := s.projectEntryDir(ctx, t.ProjectID) // the project must exist
		return err
	default:
		return fmt.Errorf("%w: unknown scope %q", ErrInvalidTarget, t.Scope)
	}
}

func (s *Service) saveFolders(ctx context.Context, folders storedFolders) error {
	if s.preferences == nil {
		return nil
	}
	raw, err := json.Marshal(folders)
	if err != nil {
		return fmt.Errorf("encode memory folders: %w", err)
	}
	if _, err := s.preferences.Set(ctx, configPreferenceScope, foldersPreferenceKey, raw, false); err != nil {
		return fmt.Errorf("persist memory folders: %w", err)
	}
	return nil
}

// cleanFolders validates and normalizes the folders of one scope, dropping
// duplicates.
func cleanFolders(paths []string) ([]string, error) {
	if len(paths) > maxLinkedFolders {
		return nil, fmt.Errorf("%w: at most %d folders per scope", ErrInvalidFolder, maxLinkedFolders)
	}
	home, _ := config.HomeDir()
	dirs := make([]string, 0, len(paths))
	for _, path := range paths {
		path = strings.TrimSpace(path)
		if !filepath.IsAbs(path) {
			return nil, fmt.Errorf("%w: %q is not an absolute path", ErrInvalidFolder, path)
		}
		dir := filepath.Clean(path)
		if home != "" && (isWithin(dir, home) || isWithin(home, dir)) {
			return nil, fmt.Errorf("%w: %s overlaps the Yishan home", ErrInvalidFolder, dir)
		}
		if slices.Contains(strings.Split(filepath.ToSlash(dir), "/"), config.ContextDirName()) {
			return nil, fmt.Errorf("%w: %s is inside a %s directory", ErrInvalidFolder, dir, config.ContextDirName())
		}
		if !slices.Contains(dirs, dir) {
			dirs = append(dirs, dir)
		}
	}
	return dirs, nil
}

// checkOverlaps refuses a folder inside another linked folder: a document is
// indexed once, from one folder.
func checkOverlaps(refs []index.FolderRef) error {
	for i, a := range refs {
		for _, b := range refs[i+1:] {
			if isWithin(a.Dir, b.Dir) || isWithin(b.Dir, a.Dir) {
				return fmt.Errorf("%w: %s overlaps %s, which is linked already", ErrInvalidFolder, a.Dir, b.Dir)
			}
		}
	}
	return nil
}

// isWithin reports whether path is dir or inside it.
func isWithin(path, dir string) bool {
	rel, err := filepath.Rel(dir, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) &&
		!filepath.IsAbs(rel)
}

// SyncFolders brings the index up to date with the linked folders and
// records what it found. A folder that cannot be read is reported, not an
// error; the other folders are still indexed.
func (s *Service) SyncFolders() {
	s.folderSyncMu.Lock()
	defer s.folderSyncMu.Unlock()
	s.syncFoldersLocked()
}

// syncStaleFolders syncs the linked folders when the last sync is older than
// folderSyncInterval, unless a sync is running.
func (s *Service) syncStaleFolders() {
	if !s.folderSyncMu.TryLock() {
		return
	}
	defer s.folderSyncMu.Unlock()
	if s.now().Sub(s.folderSyncedAt) < folderSyncInterval {
		return
	}
	s.syncFoldersLocked()
}

func (s *Service) syncFoldersLocked() {
	s.foldersMu.Lock()
	refs := s.folders.refs()
	s.foldersMu.Unlock()
	statuses, err := s.db.ReconcileFolders(refs)
	if err != nil {
		log.Warn().Err(err).Msg("memory folder sync failed")
	}
	found := make(map[string]index.FolderStatus, len(statuses))
	for _, status := range statuses {
		found[status.Dir] = status
		if status.Problem != "" {
			log.Warn().Str("dir", status.Dir).Str("problem", status.Problem).Msg("memory folder not fully indexed")
		}
	}
	s.foldersMu.Lock()
	s.folderStatus = found
	s.foldersMu.Unlock()
	s.folderSyncedAt = s.now()
}
