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

// LegacyProjectFile returns the 0.27 MEMORY.md of a context root.
func LegacyProjectFile(contextRoot string) string {
	return filepath.Join(contextRoot, legacy.ProjectFileName)
}

// LegacyPersonaFile returns the 0.27 PERSONA.md of a 0.27 user memory dir.
func LegacyPersonaFile(legacyDir string) string {
	return filepath.Join(legacyDir, legacy.PersonaFileName)
}

// LegacyLockFile returns the lock file 0.27 kept beside a memory file.
func LegacyLockFile(path string) string {
	return path + legacyLockSuffix
}

// MigratedFile returns the name a migrated memory file is renamed to.
func MigratedFile(path string) string {
	return path + legacy.MigratedSuffix
}

// The 0.27 memory files are converted once, by the 0.28 home upgrade. Each
// file becomes one batch of entries and is then renamed with
// legacy.MigratedSuffix. A file that fails is rolled back and left in place.

// MigrateLegacyProject turns the MEMORY.md of a context root into entries of
// the project and returns how many it made. A missing file is not an error.
func (s *Service) MigrateLegacyProject(ctx context.Context, contextRoot, projectID string) (int, error) {
	path := LegacyProjectFile(contextRoot)
	if !fileExists(path) {
		return 0, nil
	}
	dir, err := s.projectEntryDir(ctx, projectID)
	if err != nil {
		return 0, err
	}
	return s.migrateLegacyFile(ctx, path, dir, legacy.ParseProject)
}

// MigrateLegacyPersona turns the 0.27 PERSONA.md in legacyDir into user
// entries, keeps the migrated copy in the user directory and removes
// legacyDir, with its empty global/ directory, once nothing else is in it.
func (s *Service) MigrateLegacyPersona(ctx context.Context, legacyDir string) (int, error) {
	if s.userDir == "" {
		return 0, errors.New("the user memory directory is not set")
	}
	persona := LegacyPersonaFile(legacyDir)
	count, err := s.migrateLegacyFile(ctx, persona, s.userEntryDir(), legacy.ParsePersona)
	if err != nil {
		return count, err
	}
	migrated := MigratedFile(persona)
	if fileExists(migrated) {
		if err := os.MkdirAll(s.userDir, 0o755); err != nil {
			return count, fmt.Errorf("create the user memory directory: %w", err)
		}
		if err := os.Rename(migrated, filepath.Join(s.userDir, filepath.Base(migrated))); err != nil {
			return count, fmt.Errorf("move the migrated persona: %w", err)
		}
	}
	removeEmptyDir(filepath.Join(legacyDir, legacyGlobalDirName))
	removeEmptyDir(legacyDir)
	return count, nil
}

// migrateLegacyFile migrates one legacy file into dir, if it exists.
func (s *Service) migrateLegacyFile(ctx context.Context, path string, dir index.EntryDir,
	parse func([]byte) []legacy.Fact) (int, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("read %s: %w", path, err)
	}
	facts := parse(data)
	origin := Origin{Actor: ActorMigration, BatchID: NewBatchID()}
	if err := s.createLegacyEntries(ctx, dir, facts, origin, filepath.Base(path)); err != nil {
		if _, undoErr := s.Undo(ctx, origin.BatchID); undoErr != nil && !errors.Is(undoErr, ErrNothingToUndo) {
			return 0, fmt.Errorf("convert %s: %w (the rollback failed too: %w)", path, err, undoErr)
		}
		return 0, fmt.Errorf("convert %s, rolled back: %w", path, err)
	}
	if err := os.Rename(path, MigratedFile(path)); err != nil {
		return len(facts), fmt.Errorf("rename %s after converting it: %w", path, err)
	}
	_ = os.Remove(LegacyLockFile(path)) // the 0.27 writer's lock; absent is fine
	log.Info().Str("path", path).Int("entries", len(facts)).Str("batch", origin.BatchID).
		Msg("memory migrated legacy file")
	return len(facts), nil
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
