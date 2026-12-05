package memory

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/memory/store"
)

// SaveRequest creates or replaces one entry. An empty Slug creates a new
// entry named after the title; a Slug that exists replaces that entry and
// keeps its created date and status, and a new Slug creates it under that
// name.
type SaveRequest struct {
	Origin Origin
	Target Target
	Slug   string
	Type   entry.Type
	Title  string
	Body   string
	Source string
	Pinned bool
}

// List returns the entries of t sorted by slug, active ones only unless
// includeSuperseded is set. Files that break the format are logged and left
// out.
func (s *Service) List(ctx context.Context, t Target, includeSuperseded bool) ([]entry.Entry, error) {
	dir, err := s.entryDir(ctx, t)
	if err != nil {
		return nil, err
	}
	entries, problems := entry.LoadAll(dir.Dir)
	logInvalidEntries(problems)
	if includeSuperseded {
		return entries, nil
	}
	active := entries[:0]
	for _, e := range entries {
		if e.Status == entry.StatusActive {
			active = append(active, e)
		}
	}
	return active, nil
}

// Get returns one entry of t.
func (s *Service) Get(ctx context.Context, t Target, slug string) (entry.Entry, error) {
	dir, err := s.entryDir(ctx, t)
	if err != nil {
		return entry.Entry{}, err
	}
	return entry.Load(dir.Dir, slug)
}

// Save creates or replaces one entry and returns it as written.
func (s *Service) Save(ctx context.Context, req SaveRequest) (entry.Entry, error) {
	dir, err := s.writeDir(ctx, req.Origin, req.Target)
	if err != nil {
		return entry.Entry{}, err
	}
	defer s.lockDir(dir.Dir)()
	today := s.today()
	saved := entry.Entry{
		Slug: req.Slug, Type: req.Type, Title: req.Title, Created: today, Updated: today, Source: req.Source,
		Status: entry.StatusActive, Pinned: req.Pinned, Body: strings.TrimSpace(req.Body),
	}
	op := store.OpUpdate
	existing, err := entry.Load(dir.Dir, req.Slug)
	switch {
	case err == nil:
		saved.Created, saved.Status, saved.SupersededBy = existing.Created, existing.Status, existing.SupersededBy
		if saved.Source == "" { // an edit that names no source keeps the entry's
			saved.Source = existing.Source
		}
	case req.Slug == "":
		op, saved.Slug = store.OpCreate, entry.UniqueSlug(entry.Slugify(req.Title), func(slug string) bool {
			return fileExists(entry.Path(dir.Dir, slug))
		})
	case errors.Is(err, entry.ErrNotFound):
		op = store.OpCreate
	default:
		return entry.Entry{}, err
	}
	if err := s.writeEntry(ctx, dir, saved, req.Origin, op); err != nil {
		return entry.Entry{}, err
	}
	return saved, nil
}

// Supersede marks slug as replaced by the active entry by of the same target.
func (s *Service) Supersede(ctx context.Context, origin Origin, t Target, slug string, by string) (entry.Entry,
	error) {
	dir, err := s.writeDir(ctx, origin, t)
	if err != nil {
		return entry.Entry{}, err
	}
	defer s.lockDir(dir.Dir)()
	replaced, err := entry.Load(dir.Dir, slug)
	if err != nil {
		return entry.Entry{}, err
	}
	replacement, err := entry.Load(dir.Dir, by)
	if err != nil {
		return entry.Entry{}, err
	}
	if replacement.Slug == replaced.Slug || replacement.Status != entry.StatusActive {
		return entry.Entry{}, fmt.Errorf("%w: %s must be another active entry", ErrSupersede, by)
	}
	replaced.Status, replaced.SupersededBy, replaced.Updated = entry.StatusSuperseded, by, s.today()
	if err := s.writeEntry(ctx, dir, replaced, origin, store.OpSupersede); err != nil {
		return entry.Entry{}, err
	}
	return replaced, nil
}

// Delete removes one entry of t.
func (s *Service) Delete(ctx context.Context, origin Origin, t Target, slug string) error {
	dir, err := s.writeDir(ctx, origin, t)
	if err != nil {
		return err
	}
	defer s.lockDir(dir.Dir)()
	before := readEntryFile(dir, slug)
	if err := entry.Remove(dir.Dir, slug); err != nil {
		return err
	}
	s.refreshDirIndex(dir)
	s.recordChange(ctx, origin, changeIn(dir, slug, store.OpDelete, before, ""))
	return s.db.DeleteByPath(entry.Path(dir.Dir, slug))
}

// writeEntry writes e, records the change, then brings INDEX.md and the
// search index up to date. The caller holds the directory lock.
func (s *Service) writeEntry(ctx context.Context, dir index.EntryDir, e entry.Entry, origin Origin,
	op store.Op) error {
	before := readEntryFile(dir, e.Slug)
	if err := entry.Save(dir.Dir, e); err != nil {
		return err
	}
	s.recordChange(ctx, origin, changeIn(dir, e.Slug, op, before, readEntryFile(dir, e.Slug)))
	s.refreshDirIndex(dir)
	return s.db.IndexEntryFile(entry.Path(dir.Dir, e.Slug), dir)
}

// readEntryFile returns the content of an entry file, or "" when it is
// missing or unreadable.
func readEntryFile(dir index.EntryDir, slug string) string {
	data, err := os.ReadFile(entry.Path(dir.Dir, slug))
	if err != nil {
		return ""
	}
	return string(data)
}

// refreshDirIndex rewrites INDEX.md of dir when the directory exists. A
// failure is logged: the entry files stay the source of truth. The caller
// holds the directory lock.
func (s *Service) refreshDirIndex(dir index.EntryDir) {
	if !fileExists(dir.Dir) {
		return
	}
	entries, problems := entry.LoadAll(dir.Dir)
	logInvalidEntries(problems)
	if err := entry.WriteIndex(dir.Dir, entries); err != nil {
		log.Warn().Err(err).Str("dir", dir.Dir).Msg("memory INDEX.md update failed")
	}
}

// lockDir locks the memory directory dir and returns its unlock.
func (s *Service) lockDir(dir string) func() {
	value, _ := s.dirLocks.LoadOrStore(dir, &sync.Mutex{})
	mu := value.(*sync.Mutex)
	mu.Lock()
	return mu.Unlock
}

func (s *Service) today() string {
	return s.now().Format(entry.DateLayout)
}

// fileExists reports whether path names an existing file. Any other error
// (a parent that is not a directory, no permission) reads as absent; the
// write that follows reports it.
func fileExists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

func logInvalidEntries(problems []error) {
	for _, problem := range problems {
		log.Warn().Err(problem).Msg("memory entry file skipped")
	}
}
