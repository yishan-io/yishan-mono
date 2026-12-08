// Package layout2 is the layout step of Yishan 0.30: it moves the project
// memory entries out of the context roots into
// data/memory/projects/<projectId>/.
package layout2

import (
	"context"
	"fmt"
	"os"
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade/layouts"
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

// Step moves the project memory entries out of the context roots (0.30).
var Step = layouts.Step{
	To: 2, Release: "0.30", FromRelease: "0.28", Plan: plan, Retry: retry,
}

// Plan moves the project memory entries out of the context roots into
// data/memory/projects/<projectId>/ (0.30).
type Plan struct {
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

// plan lists the entry directories to move. A layout 0 home has its
// database elsewhere until layout 1 moved it; the step plans again then.
func plan(home string) (layouts.StepPlan, error) {
	plan := &Plan{home: home}
	found, err := findLegacyEntries(home)
	if err != nil {
		plan.Problem = err.Error()
	}
	plan.ProjectEntries = found
	return plan, nil
}

func (p *Plan) Empty() bool { return len(p.ProjectEntries) == 0 && p.Problem == "" }

func (p *Plan) Describe() []string {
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
	roots, err := layouts.ProjectContextRoots(home, filepath.Join(home, config.DataDirName))
	if err != nil {
		return nil, err
	}
	var found []LegacyEntries
	for _, root := range roots {
		dir := filepath.Join(root.ContextRoot, legacyEntryDirName)
		if info, err := os.Stat(dir); err == nil && info.IsDir() && layouts.IsPathSegment(root.ProjectID) {
			found = append(found, LegacyEntries{Dir: dir, ContextRoot: root.ContextRoot, ProjectID: root.ProjectID})
		}
	}
	return found, nil
}

func (p *Plan) Apply(ctx context.Context, b layouts.Backup, report layouts.Report) error {
	if p.Problem != "" {
		report.Fail("find the project memory directories: %s", p.Problem)
	}
	moveProjectEntries(ctx, p.home, p.ProjectEntries, b, report)
	return ctx.Err()
}

// retry moves the entry directories an earlier run could not.
func retry(ctx context.Context, home string, b layouts.Backup, report layouts.Report) {
	found, err := findLegacyEntries(home)
	if err != nil {
		report.Fail("find the project memory directories: %v", err)
		return
	}
	moveProjectEntries(ctx, home, found, b, report)
}

// moveProjectEntries moves each entry directory to the project's directory
// in data/memory/projects/ and points the memory history and curation marks
// at it. It backs up what it reads or writes first. The daemon indexes the
// new directories and drops the old rows when it starts. A directory that
// fails does not stop the upgrade: the report and the marker list it.
func moveProjectEntries(
	ctx context.Context, home string, found []LegacyEntries, b layouts.Backup, report layouts.Report,
) {
	if len(found) == 0 {
		return
	}
	memoryDir := filepath.Join(home, config.DataDirName, "memory")
	memoryDB := filepath.Join(memoryDir, "memory.db")
	projectDir := func(projectID string) string { return filepath.Join(memoryDir, "projects", projectID) }
	// Every target is backed up before any move writes to it: several
	// context roots can belong to one project.
	written := []string{memoryDB, memoryDB + "-wal", memoryDB + "-shm"}
	for _, legacy := range found {
		written = append(written, projectDir(legacy.ProjectID))
	}
	if err := layouts.SaveAndMark(b, written...); err != nil {
		report.Fail("back up the memory: %v", err)
		return
	}
	for _, legacy := range found {
		if ctx.Err() != nil {
			return
		}
		to := projectDir(legacy.ProjectID)
		count, err := moveEntryDir(ctx, b, legacy.Dir, to, memoryDB)
		if err != nil {
			report.Fail("move %s: %v", legacy.Dir, err)
			continue
		}
		report.Done("moved %d memory entries of project %s from %s to %s", count, legacy.ProjectID, legacy.Dir, to)
	}
}
