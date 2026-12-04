package memory

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/memory/store"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/preferences"
)

// Config controls automatic memory extraction. Model is optional; when empty
// the default model is used.
type Config struct {
	Enabled bool
	Model   string
}

// Deps are the dependencies of the memory service.
type Deps struct {
	DBPath string
	Config Config
	// Preferences persists configuration changes; nil keeps them in memory.
	Preferences preferences.Store
	// UserDir holds the user's entries; empty leaves the user scope
	// unavailable.
	UserDir string
	// LegacyDir is the user memory directory of Yishan 0.27 (~/.yishan/memory).
	// The migration turns its PERSONA.md into user entries, moves the migrated
	// copy into UserDir and removes LegacyDir once it is empty.
	LegacyDir string
	// OrgsDir holds one entry directory per org, named by the org id; empty
	// leaves the org scope unavailable.
	OrgsDir string
	// ProjectsDir, when set, holds one entry directory per project, named by
	// the project id, in place of the memory/ directory of the project's
	// context: a sandbox that leaves the memory in the shared context
	// directories alone. A sandboxed service neither migrates legacy memory
	// files nor distills archives, and it does not index the entries of the
	// context directories.
	ProjectsDir string
	// Projects resolves a project's org and context directory. Without it the
	// project scope is unavailable.
	Projects ProjectResolver
	// Now dates entries; nil means time.Now.
	Now func() time.Time
	// Sources lists the workspaces and task contexts ReconcileAll indexes.
	// Without it ReconcileAll indexes the user and org entries only.
	Sources func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error)
}

// Service is the only writer of memory entries. It owns the entry files of
// every scope, their INDEX.md files and the search index (index.DB), and it
// serializes the writes to each memory directory.
type Service struct {
	preferences preferences.Store
	db          *index.DB
	history     *store.History
	marks       *store.Marks
	userDir     string
	legacyDir   string
	orgsDir     string
	projectsDir string
	projects    ProjectResolver
	now         func() time.Time
	sources     func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error)

	configMu sync.RWMutex
	config   Config

	// dirLocks serializes writes per memory directory.
	// key: directory path  value: *sync.Mutex
	dirLocks sync.Map

	taskContextsMu sync.RWMutex
	taskContexts   map[string]index.TaskContextRef
}

func NewService(deps Deps) (*Service, error) {
	db, err := index.Open(deps.DBPath)
	if err != nil {
		return nil, fmt.Errorf("open memory db: %w", err)
	}
	history, err := store.NewHistory(db.Conn())
	if err != nil {
		_ = db.Close() // the history error is the one to report
		return nil, err
	}
	marks, err := store.NewMarks(db.Conn())
	if err != nil {
		_ = db.Close() // the marks error is the one to report
		return nil, err
	}
	now := deps.Now
	if now == nil {
		now = time.Now
	}
	return &Service{
		preferences: deps.Preferences, db: db, history: history, marks: marks,
		userDir: deps.UserDir, legacyDir: deps.LegacyDir,
		orgsDir: deps.OrgsDir, projectsDir: deps.ProjectsDir, projects: deps.Projects,
		now: now, sources: deps.Sources,
		config: deps.Config, taskContexts: make(map[string]index.TaskContextRef),
	}, nil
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

// OnFileChanged re-indexes a single file. worktreePath is the git worktree
// directory; the canonical context root is resolved internally.
func (s *Service) OnFileChanged(filePath string, worktreePath string, projectID string) error {
	if taskContext, documentType, ok := s.findTaskContext(filePath); ok {
		return s.db.IndexTaskContextFileOnDisk(filePath, taskContext, documentType)
	}
	contextRoot := index.ResolveContextRoot(worktreePath)
	if index.IsEntryPath(filePath, contextRoot) {
		if s.sandboxed() {
			return nil
		}
		return s.onEntryFileChanged(filePath, index.ProjectEntryDir(contextRoot, projectID))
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
	slashed := filepath.ToSlash(filePath)
	homeSegment := "/" + yishanHomeName() + "/"
	// Match canonical context dirs.
	if strings.Contains(slashed, homeSegment+"contexts/") {
		// Canonical context files live directly under the context root (or its
		// subdirs). A ".my-context" component under a context root is the
		// nested duplicate created when a writer's project root pointed at the
		// context root itself — never index it, so the misplacement surfaces
		// instead of being silently absorbed into search.
		return !strings.Contains(slashed, "/.my-context/")
	}
	// Other paths under the Yishan home (e.g. worktree symlink paths) are
	// never indexed directly — the caller resolves .my-context symlinks to
	// their canonical target first.
	if strings.Contains(slashed, homeSegment) {
		return false
	}
	// Project-root real `.my-context` directories (non-git projects): index
	// .md files under `/.my-context/`, except a nested `.my-context` inside
	// one (the same misplacement pattern, now inside the project dir itself).
	return strings.Contains(slashed, "/.my-context/") && !strings.Contains(slashed, "/.my-context/.my-context/")
}

// yishanHomeName is the last path segment of the Yishan home (".yishan" by
// default), which marks the paths under it.
func yishanHomeName() string {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return config.DirName
	}
	return filepath.Base(yishanHome)
}

// Marks stores how far extraction has read each source.
func (s *Service) Marks() *store.Marks { return s.marks }
