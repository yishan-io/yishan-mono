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

// Config controls automatic memory extraction, which is always on. Model is
// optional; when empty the default model is used.
type Config struct {
	Model string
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
	// ProjectsDir holds one entry directory per project, named by the
	// project id; empty leaves the project scope unavailable.
	ProjectsDir string
	// Projects checks that a project exists before its memory is used; nil
	// accepts every project id.
	Projects ProjectLookup
	// Now dates entries; nil means time.Now.
	Now func() time.Time
	// Sources lists the workspaces and task contexts ReconcileAll indexes.
	// Without it ReconcileAll indexes the user entries only.
	Sources func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error)
	// OwnsContextRoot reports whether the curation may distill a context
	// root's archive/ files, which it renames once distilled. A workspace's
	// .my-context can link into another Yishan home, such as the default
	// home seen from a development home. Nil owns every root.
	OwnsContextRoot func(contextRoot string) bool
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
	projectsDir string
	projects    ProjectLookup
	now         func() time.Time
	sources     func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error)
	ownsRoot    func(string) bool

	configMu sync.RWMutex
	config   Config

	// dirLocks serializes writes per memory directory.
	// key: directory path  value: *sync.Mutex
	dirLocks sync.Map

	taskContextsMu sync.RWMutex
	taskContexts   map[string]index.TaskContextRef

	// foldersMu guards the linked folders and what their last sync found.
	foldersMu    sync.Mutex
	folders      storedFolders
	folderStatus map[string]index.FolderStatus
	// folderSyncMu serializes folder syncs; folderSyncedAt is when the last
	// one ran.
	folderSyncMu   sync.Mutex
	folderSyncedAt time.Time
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
	s := &Service{
		preferences: deps.Preferences, db: db, history: history, marks: marks,
		userDir: deps.UserDir, projectsDir: deps.ProjectsDir, projects: deps.Projects,
		now: now, sources: deps.Sources, ownsRoot: deps.OwnsContextRoot,
		config: deps.Config, taskContexts: make(map[string]index.TaskContextRef),
	}
	s.loadFolders(context.Background())
	return s, nil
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

// OnFileChanged re-indexes a single document. worktreePath is the git
// worktree directory; the canonical context root is resolved internally.
func (s *Service) OnFileChanged(filePath string, worktreePath string, projectID string) error {
	if taskContext, documentType, ok := s.findTaskContext(filePath); ok {
		return s.db.IndexTaskContextFileOnDisk(filePath, taskContext, documentType)
	}
	contextRoot := index.ResolveContextRoot(worktreePath)
	if index.IsLegacyEntryPath(filePath, contextRoot) || index.IsTopLevelTaskContextPath(filePath, contextRoot) ||
		s.isManagedTaskContextPath(filePath) || !shouldIndexPath(filePath) {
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
	contextSegment := "/" + config.ContextDirName() + "/"
	homeSegment := "/" + yishanHomeName() + "/"
	// Match canonical context dirs.
	if strings.Contains(slashed, homeSegment+"contexts/") {
		// Canonical context files live directly under the context root (or its
		// subdirs). A ".my-context" component under a context root is the
		// nested duplicate created when a writer's project root pointed at the
		// context root itself — never index it, so the misplacement surfaces
		// instead of being silently absorbed into search.
		return !strings.Contains(slashed, contextSegment)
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
	return strings.Contains(slashed, contextSegment) &&
		!strings.Contains(slashed, contextSegment+config.ContextDirName()+"/")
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
