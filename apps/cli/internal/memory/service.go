package memory

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"sync"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/preferences"
)

// Config controls automatic memory extraction. Model is optional; when empty
// the default model is used.
type Config struct {
	Enabled bool
	Model   string
}

// Service is the application facade for the memory workflows: index storage
// (index.DB) and the reconciliation and search entry points.
type Service struct {
	// preferences persists configuration changes; nil keeps them in memory.
	preferences preferences.Store
	db          *index.DB

	configMu sync.RWMutex
	config   Config

	taskContextsMu sync.RWMutex
	taskContexts   map[string]index.TaskContextRef
}

func NewService(dbPath string, config Config, preferences preferences.Store) (*Service, error) {
	db, err := index.Open(dbPath)
	if err != nil {
		return nil, fmt.Errorf("open memory db: %w", err)
	}

	svc := &Service{
		db:           db,
		config:       config,
		taskContexts: make(map[string]index.TaskContextRef),
		preferences:  preferences,
	}
	return svc, nil
}

func (s *Service) Close() error {
	return s.db.Close()
}

func (s *Service) Config() Config {
	s.configMu.RLock()
	defer s.configMu.RUnlock()
	return s.config
}

func (s *Service) UpdateConfig(cfg Config) {
	s.configMu.Lock()
	defer s.configMu.Unlock()
	s.config = cfg
}

// ReconcileWithTaskContexts refreshes existing Memory roots and registered Local Task contexts.
func (s *Service) ReconcileWithTaskContexts(
	refs []index.WorkspaceRef,
	taskContexts []index.TaskContextRef,
) (index.ReconcileResult, error) {
	result, err := s.db.Reconcile(index.ReconcileInput{Workspaces: refs, TaskContexts: taskContexts})
	if err != nil {
		return index.ReconcileResult{}, err
	}
	s.registerTaskContexts(taskContexts)
	log.Debug().
		Int("inserted", result.Inserted).
		Int("updated", result.Updated).
		Int("deleted", result.Deleted).
		Msg("memory index reconciled")
	return result, nil
}

func (s *Service) Search(
	ctx context.Context,
	query string,
	projectID string,
	limit int,
) ([]index.SearchResult, error) {
	_ = ctx
	return s.db.SearchMemory(index.SearchInput{
		Query:     query,
		ProjectID: projectID,
		Limit:     limit,
	})
}

// OnFileChanged re-indexes a single file. worktreePath is the git worktree
// directory; the canonical context root is resolved internally.
func (s *Service) OnFileChanged(filePath string, worktreePath string, projectID string) error {
	if taskContext, documentType, ok := s.findTaskContext(filePath); ok {
		return s.db.IndexTaskContextFileOnDisk(filePath, taskContext, documentType)
	}
	contextRoot := index.ResolveContextRoot(worktreePath)
	if index.IsEntryPath(filePath, contextRoot) {
		return s.db.IndexEntryFile(filePath, index.ProjectEntryDir(contextRoot, projectID))
	}
	if index.IsTopLevelTaskContextPath(filePath, contextRoot) || s.isManagedTaskContextPath(filePath) ||
		!shouldIndexPath(filePath) {
		return nil
	}
	return s.db.IndexFileOnDisk(filePath, contextRoot, projectID)
}

func (s *Service) OnFileDeleted(filePath string) error {
	return s.db.DeleteByPath(index.CanonicalTaskContextRoot(filePath))
}

func (s *Service) ShouldIndex(filePath string) bool {
	if _, _, ok := s.findTaskContext(filePath); ok {
		return true
	}
	return !s.isManagedTaskContextPath(filePath) && shouldIndexPath(filePath)
}

func shouldIndexPath(filePath string) bool {
	if !strings.HasSuffix(filepath.Base(filePath), ".md") {
		return false
	}
	// Match canonical context dirs.
	slashed := filepath.ToSlash(filePath)
	if strings.Contains(slashed, "/.yishan/contexts/") {
		// Canonical context files live directly under the context root (or its
		// subdirs). A ".my-context" component under a context root is the
		// nested duplicate created when a writer's project root pointed at the
		// context root itself — never index it, so the misplacement surfaces
		// instead of being silently absorbed into search.
		return !strings.Contains(slashed, "/.my-context/")
	}
	// Other paths under the managed ~/.yishan root (e.g. worktree symlink paths)
	// are never indexed directly — the caller resolves .my-context symlinks to
	// their canonical target first.
	if strings.Contains(slashed, "/.yishan/") {
		return false
	}
	// Project-root real `.my-context` directories (non-git projects): index
	// .md files under `/.my-context/`, except a nested `.my-context` inside
	// one (the same misplacement pattern, now inside the project dir itself).
	return strings.Contains(slashed, "/.my-context/") && !strings.Contains(slashed, "/.my-context/.my-context/")
}
