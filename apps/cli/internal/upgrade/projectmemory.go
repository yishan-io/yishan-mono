package upgrade

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
)

// layout1BackupPrefix names the backups of homes with the 0.28 layout.
const layout1BackupPrefix = "0.28"

// contextRoot is the context root of one project.
type contextRoot struct {
	ContextRoot string
	ProjectID   string
}

// LegacyEntries is the directory of project entries one context root held
// before 0.30; the layout 2 upgrade moves it to the data directory.
type LegacyEntries struct {
	Dir         string
	ContextRoot string
	ProjectID   string
}

// projectContextRoots lists the context roots of the projects in the
// database of dataDir, once per root: those the workspaces' .my-context
// links point to, then contexts/<projectId> in the home. It skips the roots
// another Yishan home owns.
func projectContextRoots(home, dataDir string) ([]contextRoot, error) {
	if !exists(filepath.Join(dataDir, "yishan.db")) {
		return nil, nil
	}
	database, err := sqlite.OpenReadOnly(dataDir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = database.Close() }() // read-only
	pairs, err := queryPairs(database.Query(`SELECT local_path, project_id FROM workspaces
		WHERE COALESCE(local_path, '') <> '' AND COALESCE(project_id, '') <> '' ORDER BY created_at`))
	if err != nil {
		return nil, fmt.Errorf("list workspaces: %w", err)
	}
	projects, err := queryPairs(database.Query(`SELECT '', id FROM projects ORDER BY id`))
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	for _, project := range projects {
		pairs = append(pairs, [2]string{"", project[1]})
	}
	seen := map[string]bool{}
	var roots []contextRoot
	for _, pair := range pairs {
		root := projectRoot(home, pair[0], pair[1])
		if root == "" || seen[root] || !ownsContextRoot(home, root) {
			continue
		}
		seen[root] = true
		roots = append(roots, contextRoot{ContextRoot: root, ProjectID: pair[1]})
	}
	return roots, nil
}

// projectRoot resolves the context root a worktree links, or, without a
// worktree, the project's directory under contexts/; "" when there is none.
func projectRoot(home, worktree, projectID string) string {
	if worktree != "" {
		return index.ResolveContextRoot(worktree)
	}
	if filepath.Base(projectID) != projectID || projectID == "." || projectID == ".." {
		return ""
	}
	root, err := filepath.EvalSymlinks(filepath.Join(home, "contexts", projectID)) // as the links resolve
	if err != nil {
		return ""
	}
	if info, err := os.Stat(root); err != nil || !info.IsDir() {
		return ""
	}
	return root
}

// queryPairs reads rows of two text columns.
func queryPairs(rows *sql.Rows, err error) ([][2]string, error) {
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }() // read-only
	var pairs [][2]string
	for rows.Next() {
		var pair [2]string
		if err := rows.Scan(&pair[0], &pair[1]); err != nil {
			return nil, err
		}
		pairs = append(pairs, pair)
	}
	return pairs, rows.Err()
}

// findLegacyEntries lists the project entry directories the context roots of
// the projects in the database of dataDir hold, once per root.
func findLegacyEntries(home, dataDir string) ([]LegacyEntries, error) {
	roots, err := projectContextRoots(home, dataDir)
	if err != nil {
		return nil, err
	}
	var found []LegacyEntries
	for _, root := range roots {
		dir := memory.LegacyEntryDir(root.ContextRoot)
		if info, err := os.Stat(dir); err == nil && info.IsDir() {
			found = append(found, LegacyEntries{Dir: dir, ContextRoot: root.ContextRoot, ProjectID: root.ProjectID})
		}
	}
	return found, nil
}

// moveProjectEntries moves the project entries out of the context roots into
// data/memory/projects/<projectId>/. It backs up each directory it reads or
// writes and the memory index first. A failure does not stop the upgrade:
// the report and the marker list it, and a retry moves it.
func moveProjectEntries(ctx context.Context, home string, b *backup, report *Report) {
	dataDir := filepath.Join(home, config.DataDirName)
	found, err := findLegacyEntries(home, dataDir)
	if err != nil {
		report.fail("find the project memory directories: %v", err)
		return
	}
	if len(found) == 0 {
		return
	}
	dirs := memoryDirsOf(dataDir)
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
	svc, err := dirs.open()
	if err != nil {
		report.fail("open the memory: %v", err)
		return
	}
	defer func() { _ = svc.Close() }() // every move is committed as it is made
	for _, legacy := range found {
		to := dirs.project(legacy.ProjectID)
		if err := b.save(legacy.Dir); err != nil {
			report.fail("back up %s: %v", legacy.Dir, err)
			continue
		}
		count, err := svc.MoveLegacyProjectEntries(ctx, legacy.ContextRoot, legacy.ProjectID)
		if err != nil {
			report.fail("move %s: %v", legacy.Dir, err)
			continue
		}
		report.done("moved %d memory entries of project %s from %s to %s", count, legacy.ProjectID, legacy.Dir, to)
	}
}

// upgradeLayout1 brings a home with the 0.28 layout to the current one: it
// moves the project entries out of the context roots. Problems of the 0.28
// upgrade stay in the marker for a retry.
func upgradeLayout1(ctx context.Context, plan Plan, now time.Time) (Report, error) {
	marker := plan.marker
	marker.Layout = CurrentLayout
	if len(plan.ProjectEntries) == 0 && plan.MemoryProblem == "" {
		return Report{Home: plan.Home, Status: StatusFresh, Failed: marker.Problems}, writeMarker(plan.Home, marker)
	}
	report := &Report{Home: plan.Home, Status: StatusUpgraded}
	lock, err := takeHome(plan.Home)
	if err != nil {
		return *report, err
	}
	defer lock.Release()
	b, err := newBackup(plan.Home, layout1BackupPrefix, plan.FromLayout, now)
	if err != nil {
		return *report, err
	}
	report.Backup = b.dir
	if err = b.save(markerPath(plan.Home)); err == nil {
		moveProjectEntries(ctx, plan.Home, b, report)
		marker.UpgradedFrom, marker.UpgradedAt, marker.Backup = layout1BackupPrefix, now.UTC(), b.relDir()
		marker.Problems = append(marker.Problems, report.Failed...)
		err = writeMarker(plan.Home, marker)
	}
	report.Err = err
	writeReport(b, report)
	if err != nil {
		return *report, fmt.Errorf("upgrade %s (the backup is in %s): %w", plan.Home, b.dir, err)
	}
	return *report, nil
}

// holdsMarker reports whether a backup holds the home marker, which a
// restore then puts back instead of removing it.
func (m manifest) holdsMarker(home string) bool {
	for _, file := range m.Files {
		if file.Path == markerPath(home) {
			return true
		}
	}
	return false
}
