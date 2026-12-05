package app

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/project"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// fileChangeBacklog bounds the file change events waiting for memory indexing.
const fileChangeBacklog = 128

// newMemory opens the memory service on <dataDir>/memory/memory.db. A failed
// open is non-fatal: memory features are disabled but the daemon keeps
// running.
func newMemory(cfg Config, st stores, svc *services, lc *lifecycle) *memory.Service {
	mem, err := memory.NewService(memory.Deps{
		DBPath:      filepath.Join(cfg.DataDir, "memory", "memory.db"),
		Config:      memory.LoadConfig(context.Background(), st.Preferences),
		Preferences: st.Preferences,
		UserDir:     cfg.Memory.User,
		OrgsDir:     cfg.Memory.Orgs,
		Projects:    memoryProjects{projects: svc.Projects, workspaces: st.Workspaces, nodeID: cfg.NodeID},
		Sources:     memorySources(st, svc),

		OwnsContextRoot: ownsContextRoot,
	})
	if err != nil {
		log.Warn().Err(err).Msg("memory service initialization failed, memory features disabled")
		return nil
	}
	lc.OnStop(func() {
		if err := mem.Close(); err != nil {
			log.Warn().Err(err).Msg("failed to close memory service")
		}
	})
	return mem
}

// ownsContextRoot reports whether this daemon's extraction and curation may
// write to contextRoot. The default home owns every root, since it writes the
// context links in the user's own clones. Another home, such as the
// development home, owns only the roots inside it: a workspace there can be
// one of the user's clones, whose .my-context links into the default home.
func ownsContextRoot(contextRoot string) bool {
	if config.IsDefaultHome() {
		return true
	}
	home, err := config.HomeDir()
	if err != nil {
		return false
	}
	if resolved, err := filepath.EvalSymlinks(home); err == nil {
		home = resolved // context roots are resolved paths
	}
	rel, err := filepath.Rel(home, contextRoot)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// MemoryDirs places the memory entry directories; see memory.Deps.
type MemoryDirs struct {
	User string
	Orgs string
}

// memoryProjects resolves a project's org, and its context directory through
// the project's primary workspace on this node.
type memoryProjects struct {
	projects   *project.Service
	workspaces *workspacestore.Workspaces
	nodeID     string
}

func (m memoryProjects) ResolveProject(ctx context.Context, projectID string) (memory.ProjectInfo, error) {
	found, ok, err := m.projects.Project(ctx, projectID)
	if err != nil {
		return memory.ProjectInfo{}, fmt.Errorf("read project: %w", err)
	}
	if !ok {
		return memory.ProjectInfo{}, fmt.Errorf("%w: unknown project %s", memory.ErrInvalidTarget, projectID)
	}
	info := memory.ProjectInfo{OrgID: found.OrganizationID}
	primary, ok, err := m.workspaces.Primary(ctx, projectID, m.nodeID)
	if err != nil {
		return memory.ProjectInfo{}, fmt.Errorf("read primary workspace: %w", err)
	}
	if ok && primary.LocalPath != "" {
		info.ContextRoot = index.ResolveContextRoot(primary.LocalPath)
	}
	return info, nil
}

// reconcileMemoryOnStart rebuilds the memory index from disk in the
// background once the daemon has started, so hand edits made while it was
// stopped are picked up. The 0.27 memory files were converted by the home
// upgrade before the daemon started. Stop waits for a running reconcile.
func reconcileMemoryOnStart(st stores, svc *services, lc *lifecycle) {
	if svc.Memory == nil {
		return
	}
	done := make(chan struct{})
	lc.OnStart("memory reconcile", func() error {
		go func() {
			defer close(done)
			reconcileMemory(context.Background(), st, svc)
		}()
		return nil
	})
	lc.OnStop(func() { <-done })
}

func reconcileMemory(ctx context.Context, st stores, svc *services) {
	if _, err := svc.Memory.ReconcileAll(ctx); err != nil {
		log.Warn().Err(err).Msg("memory reconcile failed")
	}
}

// memorySources lists the local workspaces and the Local Task context
// directories the memory index covers. It reads svc.LocalTasks when called,
// after the services are built.
func memorySources(st stores, svc *services) func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef,
	error) {
	return func(ctx context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error) {
		records, err := st.Workspaces.List(ctx)
		if err != nil {
			return nil, nil, fmt.Errorf("list workspaces: %w", err)
		}
		refs := make([]index.WorkspaceRef, 0, len(records))
		for _, record := range records {
			if record.LocalPath != "" {
				refs = append(refs, index.WorkspaceRef{WorktreePath: record.LocalPath, ProjectID: record.ProjectID})
			}
		}
		taskContexts, err := svc.taskContexts().ListTaskContexts(ctx)
		if err != nil {
			return nil, nil, fmt.Errorf("list task contexts: %w", err)
		}
		return refs, taskContexts, nil
	}
}

// indexFileChanges feeds workspace file changes to memory indexing on its own
// goroutine, so slow indexing never holds up the watcher.
func indexFileChanges(in infra, s state, mem *memory.Service, lc *lifecycle) {
	if mem == nil {
		return
	}
	changes := make(chan watch.FilesChanged, fileChangeBacklog)
	stop, done := make(chan struct{}), make(chan struct{})
	in.Watcher.OnFilesChanged(func(event watch.FilesChanged) {
		if len(event.Paths) == 0 {
			return // a full refresh names no files to index
		}
		select {
		case changes <- event:
		case <-stop:
		default:
			log.Warn().Str("root", event.Root).Msg("memory indexing backlog full; dropping file changes")
		}
	})
	lc.OnStart("memory file indexing", func() error {
		go indexChanges(s, mem, changes, stop, done)
		return nil
	})
	lc.OnStop(func() {
		close(stop)
		<-done
	})
}

func indexChanges(s state, mem *memory.Service, changes <-chan watch.FilesChanged, stop, done chan struct{}) {
	defer close(done)
	for {
		select {
		case <-stop:
			return
		case event := <-changes:
			var projectID string
			if ws, ok := s.Registry.GetByPath(event.Root); ok {
				projectID = ws.ProjectID
			}
			mem.OnWorkspaceFilesChanged(event.Root, projectID, event.Paths)
		}
	}
}
