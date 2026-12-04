package memory

import (
	"context"
	"fmt"
	"os"
	"sort"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/memory/store"
)

// History returns the recorded changes of t, newest first. beforeID pages
// back; limit bounds the page, zero meaning all.
func (s *Service) History(ctx context.Context, t Target, beforeID int64, limit int) ([]store.Change, error) {
	dir, err := s.entryDir(ctx, t)
	if err != nil {
		return nil, err
	}
	return s.history.List(ctx, store.HistoryFilter{Dir: dir.Dir, BeforeID: beforeID, Limit: limit})
}

// Undo reverts the changes of a batch that are not undone yet, newest first,
// as one new batch whose id it returns. It refuses, changing nothing, when an
// entry file changed after the batch.
func (s *Service) Undo(ctx context.Context, batchID string) (string, error) {
	changes, err := s.history.Batch(ctx, batchID)
	if err != nil {
		return "", err
	}
	pending := undoable(changes)
	if len(pending) == 0 {
		return "", fmt.Errorf("%w: batch %s", ErrNothingToUndo, batchID)
	}
	dirs := changeDirs(pending)
	defer s.lockDirs(dirs)()
	if err := checkUnchanged(pending); err != nil {
		return "", err
	}
	undo := Origin{Actor: ActorUndo, BatchID: NewBatchID()}
	for _, change := range pending {
		if err := s.revert(ctx, undo, change); err != nil {
			return undo.BatchID, err
		}
	}
	for _, dir := range dirs {
		s.refreshDirIndex(dir)
	}
	return undo.BatchID, nil
}

// undoable returns the changes not undone yet, newest first.
func undoable(changes []store.Change) []store.Change {
	var pending []store.Change
	for i := len(changes) - 1; i >= 0; i-- {
		if changes[i].UndoneBy == 0 {
			pending = append(pending, changes[i])
		}
	}
	return pending
}

// checkUnchanged requires every file to hold what the newest change of the
// batch left in it.
func checkUnchanged(pending []store.Change) error {
	seen := map[string]bool{}
	for _, change := range pending {
		path := entry.Path(change.Dir, change.Slug)
		if seen[path] {
			continue
		}
		seen[path] = true
		current, err := os.ReadFile(path)
		if err != nil && !os.IsNotExist(err) {
			return fmt.Errorf("read %s: %w", path, err)
		}
		if string(current) != change.After {
			return fmt.Errorf("%w: %s", ErrUndoConflict, change.Slug)
		}
	}
	return nil
}

// revert puts back the content change replaced and records it.
func (s *Service) revert(ctx context.Context, origin Origin, change store.Change) error {
	dir := index.EntryDir{Dir: change.Dir, Scope: change.Scope, OrgID: change.OrgID, ProjectID: change.ProjectID}
	var err error
	if change.Before == "" {
		err = entry.Remove(dir.Dir, change.Slug)
	} else {
		err = entry.Restore(dir.Dir, change.Slug, []byte(change.Before))
	}
	if err != nil {
		return fmt.Errorf("undo change %d: %w", change.ID, err)
	}
	undo := changeIn(dir, change.Slug, store.OpUndo, change.After, change.Before)
	undo.Undoes = change.ID
	undoID := s.recordChange(ctx, origin, undo)
	if undoID != 0 {
		if err := s.history.MarkUndone(ctx, change.ID, undoID); err != nil {
			log.Warn().Err(err).Int64("change", change.ID).Msg("memory undo not marked")
		}
	}
	return s.db.IndexEntryFile(entry.Path(dir.Dir, change.Slug), dir)
}

// changeIn describes a change to the entry slug of dir.
func changeIn(dir index.EntryDir, slug string, op store.Op, before string, after string) store.Change {
	return store.Change{
		Op: op, Scope: dir.Scope, OrgID: dir.OrgID, ProjectID: dir.ProjectID, Dir: dir.Dir, Slug: slug,
		Before: before, After: after,
	}
}

// recordChange stores change as made by origin now and returns its id. A
// failure is logged and returns zero: the file change it describes has
// already happened.
func (s *Service) recordChange(ctx context.Context, origin Origin, change store.Change) int64 {
	change.BatchID, change.Actor, change.At = origin.BatchID, origin.Actor, s.now()
	if change.BatchID == "" {
		change.BatchID = NewBatchID()
	}
	id, err := s.history.Record(ctx, change)
	if err != nil {
		log.Warn().Err(err).Str("slug", change.Slug).Msg("memory change not recorded")
		return 0
	}
	return id
}

// changeDirs lists the directories of changes, sorted so they lock in one
// order.
func changeDirs(changes []store.Change) []index.EntryDir {
	byPath := map[string]index.EntryDir{}
	for _, c := range changes {
		byPath[c.Dir] = index.EntryDir{Dir: c.Dir, Scope: c.Scope, OrgID: c.OrgID, ProjectID: c.ProjectID}
	}
	dirs := make([]index.EntryDir, 0, len(byPath))
	for _, dir := range byPath {
		dirs = append(dirs, dir)
	}
	sort.Slice(dirs, func(i, j int) bool { return dirs[i].Dir < dirs[j].Dir })
	return dirs
}

// lockDirs locks dirs in order and returns one unlock for all of them.
func (s *Service) lockDirs(dirs []index.EntryDir) func() {
	unlocks := make([]func(), 0, len(dirs))
	for _, dir := range dirs {
		unlocks = append(unlocks, s.lockDir(dir.Dir))
	}
	return func() {
		for i := len(unlocks) - 1; i >= 0; i-- {
			unlocks[i]()
		}
	}
}

// NewBatchID returns a new batch id for changes to be undone together.
func NewBatchID() string {
	return uuid.Must(uuid.NewV7()).String()
}
