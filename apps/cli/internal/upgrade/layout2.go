package upgrade

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/platform/config"
)

// The layout 2 step is written against what layout 1 left on disk, not
// against the memory service, so later changes to the service do not change
// it.
const (
	// legacyEntryDirName is the directory of a context root that held the
	// project entries in layout 1.
	legacyEntryDirName = "memory"
	// entryIndexFileName is the generated listing of an entry directory; the
	// daemon writes it again for the new directory.
	entryIndexFileName = "INDEX.md"
)

// Layout2Plan moves the project memory entries out of the context roots into
// data/memory/projects/<projectId>/ (0.30).
type Layout2Plan struct {
	home string
	// ProjectEntries are the entry directories that move.
	ProjectEntries []LegacyEntries
	// Problem says why ProjectEntries could not be listed, or is "".
	Problem string
}

// LegacyEntries is the directory of project entries one context root held
// in layout 1.
type LegacyEntries struct {
	Dir         string
	ContextRoot string
	ProjectID   string
}

// planLayout2 lists the entry directories to move. A layout 0 home has its
// database elsewhere until layout 1 moved it; the step plans again then.
func planLayout2(home string) (StepPlan, error) {
	plan := &Layout2Plan{home: home}
	found, err := findLegacyEntries(home)
	if err != nil {
		plan.Problem = err.Error()
	}
	plan.ProjectEntries = found
	return plan, nil
}

func (p *Layout2Plan) Empty() bool { return len(p.ProjectEntries) == 0 && p.Problem == "" }

func (p *Layout2Plan) Describe() []string {
	var lines []string
	for _, dir := range p.ProjectEntries {
		lines = append(lines, fmt.Sprintf("move the memory entries of project %s out of %s", dir.ProjectID, dir.Dir))
	}
	if p.Problem != "" {
		lines = append(lines, "cannot list the project memory directories: "+p.Problem)
	}
	return lines
}

// findLegacyEntries lists the entry directories in the context roots of the
// projects of the home's database, once per root.
func findLegacyEntries(home string) ([]LegacyEntries, error) {
	roots, err := projectContextRoots(home, filepath.Join(home, config.DataDirName))
	if err != nil {
		return nil, err
	}
	var found []LegacyEntries
	for _, root := range roots {
		dir := filepath.Join(root.ContextRoot, legacyEntryDirName)
		if info, err := os.Stat(dir); err == nil && info.IsDir() && isPathSegment(root.ProjectID) {
			found = append(found, LegacyEntries{Dir: dir, ContextRoot: root.ContextRoot, ProjectID: root.ProjectID})
		}
	}
	return found, nil
}

func (p *Layout2Plan) apply(ctx context.Context, b *backup, report *Report) error {
	if p.Problem != "" {
		report.fail("find the project memory directories: %s", p.Problem)
	}
	moveProjectEntries(ctx, p.home, p.ProjectEntries, b, report)
	return ctx.Err()
}

// retryLayout2 moves the entry directories an earlier run could not.
func retryLayout2(ctx context.Context, home string, b *backup, report *Report) {
	found, err := findLegacyEntries(home)
	if err != nil {
		report.fail("find the project memory directories: %v", err)
		return
	}
	moveProjectEntries(ctx, home, found, b, report)
}

// moveProjectEntries moves each entry directory to the project's directory
// in data/memory/projects/ and points the memory history and curation marks
// at it. It backs up what it reads or writes first. The daemon indexes the
// new directories and drops the old rows when it starts. A directory that
// fails does not stop the upgrade: the report and the marker list it.
func moveProjectEntries(ctx context.Context, home string, found []LegacyEntries, b *backup, report *Report) {
	if len(found) == 0 {
		return
	}
	dirs := memoryDirsOf(filepath.Join(home, config.DataDirName))
	// Every target is backed up before any move writes to it: several
	// context roots can belong to one project.
	written := dirs.indexFiles()
	for _, legacy := range found {
		written = append(written, dirs.project(legacy.ProjectID))
	}
	if err := saveAndMark(b, written...); err != nil {
		report.fail("back up the memory: %v", err)
		return
	}
	for _, legacy := range found {
		if ctx.Err() != nil {
			return
		}
		to := dirs.project(legacy.ProjectID)
		count, err := moveEntryDir(ctx, b, legacy.Dir, to, dirs.index)
		if err != nil {
			report.fail("move %s: %v", legacy.Dir, err)
			continue
		}
		report.done("moved %d memory entries of project %s from %s to %s", count, legacy.ProjectID, legacy.Dir, to)
	}
}

// moveEntryDir moves the files of from into to and returns how many entries
// it moved. It refuses a directory holding anything but files before it
// changes anything. Run again after a failure, it moves what is left: a
// file already moved with the same content is not a conflict.
func moveEntryDir(ctx context.Context, b *backup, from, to, memoryDB string) (int, error) {
	names, err := entryDirFiles(from)
	if err != nil {
		return 0, err
	}
	if err := b.save(from); err != nil {
		return 0, err
	}
	// The history first: a retry finds the directory as long as files are
	// left in it, and repointing again changes nothing.
	if err := repointMemoryDB(ctx, memoryDB, from, to); err != nil {
		return 0, err
	}
	if err := os.MkdirAll(to, 0o755); err != nil {
		return 0, fmt.Errorf("create %s: %w", to, err)
	}
	count := 0
	for _, name := range names {
		if err := moveFile(filepath.Join(from, name), filepath.Join(to, name)); err != nil {
			return count, err
		}
		if strings.HasSuffix(name, ".md") {
			count++
		}
	}
	if err := removeFile(filepath.Join(from, entryIndexFileName)); err != nil {
		return count, err
	}
	if err := os.Remove(from); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return count, fmt.Errorf("remove %s: %w", from, err)
	}
	return count, nil
}

// entryDirFiles lists the files of an entry directory to move, without
// INDEX.md. It refuses a directory holding anything but files.
func entryDirFiles(dir string) ([]string, error) {
	items, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", dir, err)
	}
	var names []string
	for _, item := range items {
		if !item.Type().IsRegular() {
			return nil, fmt.Errorf("%s holds %s, which is not a file; move it by hand", dir, item.Name())
		}
		if item.Name() != entryIndexFileName {
			names = append(names, item.Name())
		}
	}
	return names, nil
}

// repointMemoryDB points the changes recorded for the directory from, and
// the curation marks kept for it, at the directory to. A home without the
// memory database or its tables has nothing to point.
func repointMemoryDB(ctx context.Context, path, from, to string) error {
	if !exists(path) {
		return nil
	}
	database, err := sql.Open("sqlite", path)
	if err != nil {
		return fmt.Errorf("open the memory database: %w", err)
	}
	defer func() { _ = database.Close() }() // each update is committed on its own
	statements := map[string]string{
		"memory_history":          `UPDATE memory_history SET dir = ? WHERE dir = ?`,
		"memory_extraction_marks": `UPDATE OR REPLACE memory_extraction_marks SET key = ? WHERE key = ?`,
	}
	for _, table := range []string{"memory_history", "memory_extraction_marks"} {
		var found int
		err := database.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?`, table).Scan(&found)
		if err != nil {
			return fmt.Errorf("read the memory database: %w", err)
		}
		if found == 0 {
			continue
		}
		if _, err := database.ExecContext(ctx, statements[table], to, from); err != nil {
			return fmt.Errorf("update %s: %w", table, err)
		}
	}
	return nil
}

// moveFile moves the file from to the path to. A file already at to with the
// same content only drops from; a different one is a conflict.
func moveFile(from, to string) error {
	data, err := os.ReadFile(from)
	if err != nil {
		return fmt.Errorf("read %s: %w", from, err)
	}
	existing, err := os.ReadFile(to)
	switch {
	case err == nil && bytes.Equal(existing, data):
		return removeFile(from)
	case err == nil:
		return fmt.Errorf("%s exists with other content", to)
	case !errors.Is(err, fs.ErrNotExist):
		return fmt.Errorf("read %s: %w", to, err)
	}
	if err := os.Rename(from, to); err == nil {
		return nil
	}
	// Another file system, such as a project's own .my-context directory.
	info, err := os.Stat(from)
	if err != nil {
		return fmt.Errorf("move %s: %w", from, err)
	}
	if err := os.WriteFile(to, data, info.Mode().Perm()); err != nil {
		return fmt.Errorf("move %s: %w", from, err)
	}
	return removeFile(from)
}

func removeFile(path string) error {
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("remove %s: %w", path, err)
	}
	return nil
}
