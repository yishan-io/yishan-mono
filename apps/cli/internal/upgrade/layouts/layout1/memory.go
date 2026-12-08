package layout1

import (
	"context"
	"path/filepath"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade/layouts"
)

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
		if path := memory.LegacyProjectFile(root.ContextRoot); layouts.Exists(path) {
			found = append(found, LegacyMemory{Path: path, ContextRoot: root.ContextRoot, ProjectID: root.ProjectID})
		}
	}
	return found, nil
}

// convertMemory turns the 0.27 memory files into entries: PERSONA.md into
// user entries, each MEMORY.md into project entries. It backs up each file
// and the entry directories it writes first. A failure does not stop the
// upgrade: the report and the marker list it, and a retry converts it.
func convertMemory(ctx context.Context, home string, b layouts.Backup, report layouts.Report) {
	dataDir := filepath.Join(home, config.DataDirName)
	files, err := findLegacyMemory(home, dataDir)
	if err != nil {
		report.Fail("find the 0.27 MEMORY.md files: %v", err)
	}
	legacyDir := legacyMemoryDir(home)
	if len(files) == 0 && legacyDir == "" {
		return
	}
	dirs := memoryDirsOf(dataDir)
	// Every entry directory is backed up before any conversion writes to
	// it: several MEMORY.md files can belong to one project.
	written := append(dirs.indexFiles(), dirs.user)
	for _, file := range files {
		written = append(written, dirs.project(file.ProjectID))
	}
	if err := layouts.SaveAndMark(b, written...); err != nil {
		report.Fail("back up the memory: %v", err)
		return
	}
	svc, err := dirs.open()
	if err != nil {
		report.Fail("open the memory: %v", err)
		return
	}
	defer func() { _ = svc.Close() }() // every entry is committed as it is written
	if legacyDir != "" {
		if err := b.Save(legacyDir); err != nil {
			report.Fail("back up %s: %v", legacyDir, err)
		} else {
			reportConversion(report, memory.LegacyPersonaFile(legacyDir))(svc.MigrateLegacyPersona(ctx, legacyDir))
		}
	}
	for _, file := range files {
		convertProjectMemory(ctx, svc, b, file, report)
	}
}

func convertProjectMemory(
	ctx context.Context, svc *memory.Service, b layouts.Backup, file LegacyMemory, report layouts.Report,
) {
	if err := b.Save(file.Path, memory.LegacyLockFile(file.Path)); err != nil {
		report.Fail("back up %s: %v", file.Path, err)
		return
	}
	if err := layouts.SaveAndMark(b, memory.MigratedFile(file.Path)); err != nil {
		report.Fail("back up %s: %v", memory.MigratedFile(file.Path), err)
		return
	}
	reportConversion(report, file.Path)(svc.MigrateLegacyProject(ctx, file.ContextRoot, file.ProjectID))
}

func reportConversion(report layouts.Report, path string) func(int, error) {
	return func(count int, err error) {
		if err != nil {
			report.Fail("%v", err)
			return
		}
		report.Done("converted %s into %d memory entries", path, count)
	}
}

func databaseFiles(path string) []string {
	return []string{path, path + "-wal", path + "-shm"}
}

// memoryDirs are the places of the memory in a data directory, as the daemon
// sets them.
type memoryDirs struct {
	index    string
	user     string
	projects string
}

func memoryDirsOf(dataDir string) memoryDirs {
	memoryDir := filepath.Join(dataDir, "memory")
	return memoryDirs{
		index: filepath.Join(memoryDir, "memory.db"), user: filepath.Join(memoryDir, "user"),
		projects: filepath.Join(memoryDir, "projects"),
	}
}

func (d memoryDirs) indexFiles() []string { return databaseFiles(d.index) }

func (d memoryDirs) project(projectID string) string { return filepath.Join(d.projects, projectID) }

// open opens the memory service on the dirs, without a project check: the
// project ids come from the database.
func (d memoryDirs) open() (*memory.Service, error) {
	return memory.NewService(memory.Deps{DBPath: d.index, UserDir: d.user, ProjectsDir: d.projects})
}
