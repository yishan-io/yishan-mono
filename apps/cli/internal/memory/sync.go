package memory

import (
	"context"
	"fmt"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/index"
)

// SearchRequest searches entries, documents and task documents. With a
// ProjectID and no OrgID the project's org is resolved, so the session sees
// its own org's entries and no other's. RemoteHost leaves out the user scope:
// a cloud agent running a task does not get the user's preferences.
type SearchRequest struct {
	Query             string
	ProjectID         string
	OrgID             string
	RemoteHost        bool
	IncludeSuperseded bool
	Limit             int
}

// Search returns the matches of req, best first. The user and org entry
// directories, and a sandbox's project directory, are synced first, since no
// watcher follows hand edits there.
func (s *Service) Search(ctx context.Context, req SearchRequest) ([]index.SearchResult, error) {
	if req.ProjectID != "" && req.OrgID == "" && s.projects != nil {
		if info, err := s.projects.ResolveProject(ctx, req.ProjectID); err == nil {
			req.OrgID = info.OrgID
		}
	}
	if s.userDir != "" && !req.RemoteHost {
		s.syncEntryDir(s.userEntryDir())
	}
	if s.orgsDir != "" && validatePathSegment(req.OrgID) == nil {
		s.syncEntryDir(s.orgEntryDir(req.OrgID))
	}
	if s.sandboxed() && validatePathSegment(req.ProjectID) == nil {
		s.syncEntryDir(s.sandboxProjectEntryDir(req.ProjectID))
	}
	return s.db.SearchMemory(index.SearchInput{
		Query: req.Query, ProjectID: req.ProjectID, OrgID: req.OrgID, ExcludeUser: req.RemoteHost,
		IncludeSuperseded: req.IncludeSuperseded, Limit: req.Limit,
	})
}

// Reconcile rebuilds the index from disk: the documents and project entries
// of refs (a sandbox's project entries instead of theirs), the task
// documents of taskContexts, and the user and org entries.
// It also rewrites stale INDEX.md files. It registers taskContexts for the
// watcher.
func (s *Service) Reconcile(refs []index.WorkspaceRef, taskContexts []index.TaskContextRef) (index.ReconcileResult,
	error) {
	entryDirs := s.ownEntryDirs()
	result, err := s.db.Reconcile(index.ReconcileInput{
		Workspaces: refs, TaskContexts: taskContexts, EntryDirs: entryDirs, SkipContextEntries: s.sandboxed(),
	})
	if err != nil {
		return result, err
	}
	s.registerTaskContexts(taskContexts)
	logInvalidEntries(result.Invalid)
	for _, ref := range refs {
		if s.sandboxed() {
			break
		}
		if contextRoot := index.ResolveContextRoot(ref.WorktreePath); contextRoot != "" {
			entryDirs = append(entryDirs, index.ProjectEntryDir(contextRoot, ref.ProjectID))
		}
	}
	for _, dir := range entryDirs {
		s.withDirLock(dir, s.refreshDirIndex)
	}
	log.Debug().Int("inserted", result.Inserted).Int("updated", result.Updated).Int("deleted", result.Deleted).
		Int("invalid", len(result.Invalid)).Msg("memory index reconciled")
	return result, nil
}

// ReconcileAll rebuilds the whole index from the sources the service was
// built with.
func (s *Service) ReconcileAll(ctx context.Context) (index.ReconcileResult, error) {
	var refs []index.WorkspaceRef
	var taskContexts []index.TaskContextRef
	if s.sources != nil {
		var err error
		if refs, taskContexts, err = s.sources(ctx); err != nil {
			return index.ReconcileResult{}, fmt.Errorf("list memory sources: %w", err)
		}
	}
	return s.Reconcile(refs, taskContexts)
}

// syncEntryDir brings INDEX.md and the index rows of one directory up to
// date with its files. Failures are logged; search still answers.
func (s *Service) syncEntryDir(dir index.EntryDir) {
	s.withDirLock(dir, func(dir index.EntryDir) {
		s.refreshDirIndex(dir)
		if _, err := s.db.ReconcileEntryDir(dir); err != nil {
			log.Warn().Err(err).Str("dir", dir.Dir).Msg("memory entry directory sync failed")
		}
	})
}

// onEntryFileChanged follows a changed or deleted project entry file.
func (s *Service) onEntryFileChanged(path string, dir index.EntryDir) error {
	var err error
	s.withDirLock(dir, func(dir index.EntryDir) {
		s.refreshDirIndex(dir)
		err = s.db.IndexEntryFile(path, dir)
	})
	return err
}

func (s *Service) withDirLock(dir index.EntryDir, run func(index.EntryDir)) {
	defer s.lockDir(dir.Dir)()
	run(dir)
}
