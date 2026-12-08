package upgrade

import (
	"context"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/platform/config"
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
	roots, err := projectContextRoots(home, dataDir)
	if err != nil {
		return nil, err
	}
	var found []LegacyMemory
	for _, root := range roots {
		if path := memory.LegacyProjectFile(root.ContextRoot); exists(path) {
			found = append(found, LegacyMemory{Path: path, ContextRoot: root.ContextRoot, ProjectID: root.ProjectID})
		}
	}
	return found, nil
}

// ownsContextRoot reports whether the upgrade of home may convert the memory
// in contextRoot. The default home owns every root, since it writes the
// context links in the user's own clones. Another home, such as a
// development home, owns only the roots inside it: its workspaces can be the
// user's clones, whose .my-context links into the default home.
func ownsContextRoot(home, contextRoot string) bool {
	if userHome, err := os.UserHomeDir(); err == nil &&
		filepath.Clean(home) == filepath.Join(userHome, config.DirName) {
		return true
	}
	resolvedHome, err := filepath.EvalSymlinks(home) // context roots are resolved paths
	if err != nil {
		resolvedHome = home
	}
	_, inside := relInside(resolvedHome, contextRoot)
	return inside
}

// convertMemory turns the 0.27 memory files into entries: PERSONA.md into
// user entries, each MEMORY.md into project entries. It backs up each file
// and the entry directories it writes first. A failure does not stop the
// upgrade: the report and the marker list it, and a retry converts it.
func convertMemory(ctx context.Context, home string, b *backup, report *Report) {
	dataDir := filepath.Join(home, config.DataDirName)
	files, err := findLegacyMemory(home, dataDir)
	if err != nil {
		report.fail("find the 0.27 MEMORY.md files: %v", err)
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
	if err := saveAndMark(b, written...); err != nil {
		report.fail("back up the memory: %v", err)
		return
	}
	svc, err := dirs.open()
	if err != nil {
		report.fail("open the memory: %v", err)
		return
	}
	defer func() { _ = svc.Close() }() // every entry is committed as it is written
	if legacyDir != "" {
		if err := b.save(legacyDir); err != nil {
			report.fail("back up %s: %v", legacyDir, err)
		} else {
			reportConversion(report, memory.LegacyPersonaFile(legacyDir))(svc.MigrateLegacyPersona(ctx, legacyDir))
		}
	}
	for _, file := range files {
		convertProjectMemory(ctx, svc, b, file, report)
	}
}

func convertProjectMemory(ctx context.Context, svc *memory.Service, b *backup, file LegacyMemory, report *Report) {
	if err := b.save(file.Path, memory.LegacyLockFile(file.Path)); err != nil {
		report.fail("back up %s: %v", file.Path, err)
		return
	}
	if err := saveAndMark(b, memory.MigratedFile(file.Path)); err != nil {
		report.fail("back up %s: %v", memory.MigratedFile(file.Path), err)
		return
	}
	reportConversion(report, file.Path)(svc.MigrateLegacyProject(ctx, file.ContextRoot, file.ProjectID))
}

// saveAndMark backs up paths and records them as created, so a restore sets
// aside what the upgrade wrote there and puts back what was there before.
func saveAndMark(b *backup, paths ...string) error {
	if err := b.save(paths...); err != nil {
		return err
	}
	return b.created(paths...)
}

func reportConversion(report *Report, path string) func(int, error) {
	return func(count int, err error) {
		if err != nil {
			report.fail("%v", err)
			return
		}
		report.done("converted %s into %d memory entries", path, count)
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
