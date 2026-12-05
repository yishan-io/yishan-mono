package upgrade

import (
	"context"
	"fmt"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
)

// LegacyMemory is the 0.27 MEMORY.md of one project's context root.
type LegacyMemory struct {
	Path        string
	ContextRoot string
	ProjectID   string
}

// findLegacyMemory lists the 0.27 MEMORY.md files of the context roots the
// workspaces in the database of dataDir link, once per root. It skips the
// roots another Yishan home owns.
func findLegacyMemory(home, dataDir string) ([]LegacyMemory, error) {
	if !exists(filepath.Join(dataDir, "yishan.db")) {
		return nil, nil
	}
	database, err := sqlite.OpenReadOnly(dataDir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = database.Close() }() // read-only
	rows, err := database.Query(`SELECT local_path, project_id FROM workspaces
		WHERE COALESCE(local_path, '') <> '' AND COALESCE(project_id, '') <> '' ORDER BY created_at`)
	if err != nil {
		return nil, fmt.Errorf("list workspaces: %w", err)
	}
	defer func() { _ = rows.Close() }() // read-only
	seen := map[string]bool{}
	var found []LegacyMemory
	for rows.Next() {
		var worktree, projectID string
		if err := rows.Scan(&worktree, &projectID); err != nil {
			return nil, fmt.Errorf("list workspaces: %w", err)
		}
		root := index.ResolveContextRoot(worktree)
		if root == "" || seen[root] || !ownsContextRoot(home, root) {
			continue
		}
		seen[root] = true
		if path := memory.LegacyProjectFile(root); exists(path) {
			found = append(found, LegacyMemory{Path: path, ContextRoot: root, ProjectID: projectID})
		}
	}
	return found, rows.Err()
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
// and the entry directory it writes first. A failure does not stop the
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
	memoryDir := filepath.Join(dataDir, "memory")
	userDir := filepath.Join(memoryDir, "user")
	indexFiles := databaseFiles(filepath.Join(memoryDir, "memory.db"))
	if err := saveAndMark(b, append(indexFiles, userDir)...); err != nil {
		report.fail("back up the memory: %v", err)
		return
	}
	svc, err := memory.NewService(memory.Deps{DBPath: indexFiles[0], UserDir: userDir})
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
	entryDir := index.ProjectEntryDir(file.ContextRoot, file.ProjectID).Dir
	if err := b.save(file.Path, memory.LegacyLockFile(file.Path)); err != nil {
		report.fail("back up %s: %v", file.Path, err)
		return
	}
	if err := saveAndMark(b, entryDir, memory.MigratedFile(file.Path)); err != nil {
		report.fail("back up %s: %v", entryDir, err)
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
