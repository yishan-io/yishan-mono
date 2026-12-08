package layout1

import (
	"context"
	"os"
	"path/filepath"
	"time"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade/layouts"
)

// projectEntryDirName is where 0.28 kept a project's entries: memory/ in the
// project's context root. Layout 2 moves them into the data directory.
const projectEntryDirName = "memory"

// LegacyMemory is the 0.27 MEMORY.md of one project's context root.
type LegacyMemory struct {
	Path        string
	ContextRoot string
	ProjectID   string
}

// findLegacyMemory lists the 0.27 MEMORY.md files of the context roots of
// the projects in the database of dataDir, once per root. It skips the roots
// another Yishan home owns.
func findLegacyMemory(home, dataDir string) ([]LegacyMemory, error) {
	roots, err := layouts.ProjectContextRoots(home, dataDir)
	if err != nil {
		return nil, err
	}
	var found []LegacyMemory
	for _, root := range roots {
		if path := filepath.Join(root.ContextRoot, legacyProjectFileName); layouts.Exists(path) {
			found = append(found, LegacyMemory{Path: path, ContextRoot: root.ContextRoot, ProjectID: root.ProjectID})
		}
	}
	return found, nil
}

// convertMemory turns the 0.27 memory files into 0.28 entries: PERSONA.md
// into user entries in data/memory/user/, each MEMORY.md into project
// entries in memory/ of its context root. It backs up each file and the
// entry directories first. A file that fails is left in place, with none of
// its entries; the report and the marker list it, and a retry converts it.
func convertMemory(_ context.Context, home string, b layouts.Backup, report layouts.Report) {
	files, err := findLegacyMemory(home, filepath.Join(home, config.DataDirName))
	if err != nil {
		report.Fail("find the 0.27 MEMORY.md files: %v", err)
	}
	legacyDir := legacyMemoryDir(home)
	if len(files) == 0 && legacyDir == "" {
		return
	}
	userDir := filepath.Join(home, config.DataDirName, "memory", "user")
	// Every entry directory is backed up before any conversion writes to it:
	// several context roots can share one.
	written := []string{userDir}
	for _, file := range files {
		written = append(written, filepath.Join(file.ContextRoot, projectEntryDirName))
	}
	if err := layouts.SaveAndMark(b, written...); err != nil {
		report.Fail("back up the memory: %v", err)
		return
	}
	today := time.Now()
	if legacyDir != "" {
		convertPersona(legacyDir, userDir, b, report, today)
	}
	for _, file := range files {
		entryDir := filepath.Join(file.ContextRoot, projectEntryDirName)
		convertFile(file.Path, entryDir, parseProject, b, report, today)
	}
}

// convertPersona converts PERSONA.md of the 0.27 user memory directory,
// keeps the converted file in the user directory and removes the 0.27
// directory, with its empty global/, once nothing else is in it.
func convertPersona(legacyDir, userDir string, b layouts.Backup, report layouts.Report, today time.Time) {
	if err := b.Save(legacyDir); err != nil {
		report.Fail("back up %s: %v", legacyDir, err)
		return
	}
	persona := filepath.Join(legacyDir, legacyPersonaFileName)
	if !convertFile(persona, userDir, parsePersona, b, report, today) {
		return
	}
	if migrated := persona + migratedSuffix; layouts.Exists(migrated) {
		err := os.MkdirAll(userDir, 0o755)
		if err == nil {
			err = os.Rename(migrated, filepath.Join(userDir, filepath.Base(migrated)))
		}
		if err != nil {
			report.Warn("keep %s: %v", migrated, err)
		}
	}
	removeIfEmpty(filepath.Join(legacyDir, legacyGlobalDirName))
	removeIfEmpty(legacyDir)
}

// convertFile writes the entries of one 0.27 file into dir, then renames the
// file with migratedSuffix and removes its lock. It reports whether the file
// was converted; a missing file counts as converted.
func convertFile(path, dir string, parse func([]byte) []fact, b layouts.Backup, report layouts.Report,
	today time.Time,
) bool {
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return true
	}
	if err == nil {
		err = b.Save(path, path+legacyLockSuffix)
	}
	if err == nil {
		err = layouts.SaveAndMark(b, path+migratedSuffix)
	}
	if err != nil {
		report.Fail("convert %s: %v", path, err)
		return false
	}
	written, err := writeEntries(dir, parse(data), filepath.Base(path), today)
	if err == nil {
		if err = os.Rename(path, path+migratedSuffix); err != nil {
			removeFiles(written)
		}
	}
	if err != nil {
		report.Fail("convert %s, its entries removed again: %v", path, err)
		return false
	}
	_ = os.Remove(path + legacyLockSuffix) // the 0.27 writer's lock; the backup keeps it
	report.Done("converted %s into %d memory entries", path, len(written))
	return true
}
