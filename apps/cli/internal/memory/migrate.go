package memory

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/memory/legacy"
	"yishan/apps/cli/internal/memory/store"
)

// legacyGlobalDirName is the 0.27 global memory directory, which had no
// writer; it is removed when empty.
const legacyGlobalDirName = "global"

// legacyLockSuffix names the lock file 0.27 kept beside MEMORY.md.
const legacyLockSuffix = ".lock"

// MigrateLegacy turns the memory files of Yishan 0.27 into entries, once:
// the user's PERSONA.md (in LegacyDir) becomes user preferences, and the MEMORY.md of every
// project context directory the daemon knows becomes project entries. Each
// file is migrated as one batch and then renamed with legacy.MigratedSuffix,
// so it is never migrated twice. A file that fails is rolled back and left in
// place for the next start. The archive/ files stay as documents. A sandbox
// migrates nothing: the legacy files belong to the shared memory.
func (s *Service) MigrateLegacy(ctx context.Context) {
	if s.sandboxed() {
		return
	}
	if s.userDir != "" && s.legacyDir != "" {
		s.migrateLegacyUserDir(ctx)
	}
	for _, dir := range s.contextProjectDirs(ctx) {
		contextRoot := filepath.Dir(dir.Dir)
		s.migrateLegacyFile(ctx, filepath.Join(contextRoot, legacy.ProjectFileName), dir, legacy.ParseProject)
	}
}

// migrateLegacyUserDir migrates the 0.27 PERSONA.md into user entries, keeps
// the migrated copy in the user directory and removes the old directory,
// with its empty global/ directory, once nothing else is left in it.
func (s *Service) migrateLegacyUserDir(ctx context.Context) {
	persona := filepath.Join(s.legacyDir, legacy.PersonaFileName)
	s.migrateLegacyFile(ctx, persona, s.userEntryDir(), legacy.ParsePersona)
	migrated := persona + legacy.MigratedSuffix
	if _, err := os.Stat(migrated); err == nil {
		if err := os.MkdirAll(s.userDir, 0o755); err != nil {
			log.Warn().Err(err).Msg("memory migration: create user memory directory failed")
			return
		}
		if err := os.Rename(migrated, filepath.Join(s.userDir, filepath.Base(migrated))); err != nil {
			log.Warn().Err(err).Str("path", migrated).Msg("memory migration: move migrated persona failed")
		}
	}
	removeEmptyDir(filepath.Join(s.legacyDir, legacyGlobalDirName))
	removeEmptyDir(s.legacyDir)
}

// contextProjectDirs lists the project entry directory of every context root
// the daemon's workspaces link, once each.
func (s *Service) contextProjectDirs(ctx context.Context) []index.EntryDir {
	if s.sources == nil {
		return nil
	}
	refs, _, err := s.sources(ctx)
	if err != nil {
		log.Warn().Err(err).Msg("memory migration: list workspaces failed")
		return nil
	}
	seen := map[string]bool{}
	var dirs []index.EntryDir
	for _, ref := range refs {
		contextRoot := index.ResolveContextRoot(ref.WorktreePath)
		if contextRoot == "" || seen[contextRoot] {
			continue
		}
		seen[contextRoot] = true
		dirs = append(dirs, index.ProjectEntryDir(contextRoot, ref.ProjectID))
	}
	return dirs
}

// migrateLegacyFile migrates one legacy file into dir, if it exists.
func (s *Service) migrateLegacyFile(ctx context.Context, path string, dir index.EntryDir,
	parse func([]byte) []legacy.Fact) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return
	}
	if err != nil {
		log.Warn().Err(err).Str("path", path).Msg("memory migration: read failed")
		return
	}
	facts := parse(data)
	origin := Origin{Actor: ActorMigration, BatchID: NewBatchID()}
	if err := s.createLegacyEntries(ctx, dir, facts, origin, filepath.Base(path)); err != nil {
		log.Warn().Err(err).Str("path", path).Msg("memory migration failed; rolled back, will retry")
		if _, undoErr := s.Undo(ctx, origin.BatchID); undoErr != nil && !errors.Is(undoErr, ErrNothingToUndo) {
			log.Warn().Err(undoErr).Str("path", path).Msg("memory migration rollback failed")
		}
		return
	}
	if err := os.Rename(path, path+legacy.MigratedSuffix); err != nil {
		log.Warn().Err(err).Str("path", path).Msg("memory migration: rename failed")
		return
	}
	_ = os.Remove(path + legacyLockSuffix) // the 0.27 writer's lock; absent is fine
	log.Info().Str("path", path).Int("entries", len(facts)).Str("batch", origin.BatchID).
		Msg("memory migrated legacy file")
}

// createLegacyEntries writes one new entry per fact into dir.
func (s *Service) createLegacyEntries(ctx context.Context, dir index.EntryDir, facts []legacy.Fact, origin Origin,
	fileName string) error {
	defer s.lockDir(dir.Dir)()
	for _, fact := range facts {
		date := fact.Date
		if _, err := time.Parse(entry.DateLayout, date); err != nil {
			date = s.today()
		}
		e := entry.Entry{
			Type: fact.Type, Title: fact.Title, Created: date, Updated: date, Status: entry.StatusActive,
			Source: fmt.Sprintf("migration: %s (%s)", fileName, fact.Section), Body: fact.Body,
		}
		e.Slug = entry.UniqueSlug(entry.Slugify(e.Title), func(slug string) bool {
			return fileExists(entry.Path(dir.Dir, slug))
		})
		if err := s.writeEntry(ctx, dir, e, origin, store.OpCreate); err != nil {
			return fmt.Errorf("migrate %q: %w", e.Title, err)
		}
	}
	return nil
}

// removeEmptyDir removes dir when it exists and is empty.
func removeEmptyDir(dir string) {
	items, err := os.ReadDir(dir)
	if err != nil || len(items) > 0 {
		return
	}
	if err := os.Remove(dir); err != nil {
		log.Warn().Err(err).Str("dir", dir).Msg("memory migration: remove empty directory failed")
	}
}
