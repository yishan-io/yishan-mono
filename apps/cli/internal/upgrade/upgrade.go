// Package upgrade turns an older Yishan home into the current layout, once,
// before the daemon starts: a 0.27 home into the 0.28 layout (1), and a
// layout 1 home into the 0.30 layout (2), whose project memory entries live
// in the data directory. It backs up what it changes, runs every one-time
// step in a fixed order and then writes the home marker. Restore puts a
// backed-up home back.
//
// It is a one-off for the 0.28 to 0.30 releases and is removed in 0.31,
// together with the yishan upgrade command and daemonctl.StopIn. Schema
// changes of later releases belong in sqlite migrations, not here.
package upgrade

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/rs/zerolog/log"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
)

// stopTimeout bounds the wait for a running daemon to exit.
const stopTimeout = 10 * time.Second

// legacyBackupPrefix names the backups of homes from before the marker.
const legacyBackupPrefix = "0.27"

// Plan is what an upgrade of a home would do.
type Plan struct {
	Home string
	// UpToDate is true when the home has the current layout: nothing to do.
	UpToDate bool
	// Moves are the entries of older layouts that move.
	Moves []Move
	// LegacyMemoryDir is the 0.27 user memory directory, or "".
	LegacyMemoryDir string
	// MemoryFiles are the 0.27 MEMORY.md files of the projects' context
	// roots. They are listed only when the database needs no move.
	MemoryFiles []LegacyMemory
	// ProjectEntries are the project entry directories in the context roots,
	// which move to the data directory.
	ProjectEntries []LegacyEntries
	// MemoryProblem says why MemoryFiles or ProjectEntries could not be
	// listed, or is "".
	MemoryProblem string
	// FromLayout is the layout of a home with a marker; 0 for older homes.
	FromLayout int
	// TaskContexts are the 0.27 task context directories, which move to the
	// data directory.
	TaskContexts []string
	// absentDirs are the layout 1 directories the home does not have yet.
	absentDirs []string
	marker     Marker
}

// Fresh reports whether the home holds nothing of an older layout: the
// upgrade only writes the marker.
func (p Plan) Fresh() bool {
	return !p.UpToDate && p.FromLayout == 0 && len(p.Moves) == 0 && p.LegacyMemoryDir == "" &&
		len(p.MemoryFiles) == 0 && len(p.ProjectEntries) == 0 && p.MemoryProblem == "" && len(p.TaskContexts) == 0
}

// Check plans the upgrade of home and changes nothing.
func Check(home string) (Plan, error) {
	plan := Plan{Home: home}
	marker, ok, err := ReadMarker(home)
	if err != nil {
		return plan, err
	}
	dataDir := filepath.Join(home, config.DataDirName)
	if ok && marker.Layout >= CurrentLayout {
		plan.UpToDate, plan.marker = true, marker
		return plan, nil
	}
	if ok {
		plan.FromLayout, plan.marker = marker.Layout, marker
		if plan.ProjectEntries, err = findLegacyEntries(home, dataDir); err != nil {
			plan.MemoryProblem = err.Error()
		}
		return plan, nil
	}
	if plan.Moves, err = planLayout(home); err != nil {
		return plan, err
	}
	plan.LegacyMemoryDir = legacyMemoryDir(home)
	if plan.TaskContexts, err = findLegacyTaskContexts(home); err != nil {
		return plan, err
	}
	// Opening a database of an older layout would add -wal and -shm files
	// beside it; its MEMORY.md files are listed once it has moved.
	if len(plan.Moves) == 0 {
		if plan.MemoryFiles, err = findLegacyMemory(home, dataDir); err != nil {
			plan.MemoryProblem = err.Error()
		} else if plan.ProjectEntries, err = findLegacyEntries(home, dataDir); err != nil {
			plan.MemoryProblem = err.Error()
		}
	}
	for _, name := range newLayoutDirs {
		if dir := filepath.Join(home, name); !exists(dir) {
			plan.absentDirs = append(plan.absentDirs, dir)
		}
	}
	return plan, nil
}

// Options adjust Run.
type Options struct {
	// Now dates the backup and the marker; nil means time.Now.
	Now func() time.Time
	// Retry converts again, on an upgraded home, the memory files the
	// upgrade could not convert.
	Retry bool
}

// Run upgrades home when it needs it. A home with the current layout costs
// one read of the marker. On a failed step the marker is not written and the
// error names the backup; the next Run starts again, and the steps done
// before do nothing then.
func Run(ctx context.Context, home string, opts Options) (Report, error) {
	plan, err := Check(home)
	if err != nil {
		return Report{Home: home}, err
	}
	now := time.Now
	if opts.Now != nil {
		now = opts.Now
	}
	switch {
	case plan.UpToDate && opts.Retry && len(plan.marker.Problems) > 0:
		return retry(ctx, home, plan.marker, now())
	case plan.UpToDate:
		return Report{Home: home, Status: StatusUpToDate, Failed: plan.marker.Problems}, nil
	case plan.FromLayout > 0:
		return upgradeLayout1(ctx, plan, now())
	case plan.Fresh():
		marker := Marker{Layout: CurrentLayout, UpgradedAt: now().UTC()}
		return Report{Home: home, Status: StatusFresh}, writeMarker(home, marker)
	}
	return upgrade(ctx, plan, now())
}

func upgrade(ctx context.Context, plan Plan, now time.Time) (Report, error) {
	report := &Report{Home: plan.Home, Status: StatusUpgraded}
	lock, err := takeHome(plan.Home)
	if err != nil {
		return *report, err
	}
	defer lock.Release()
	b, err := newBackup(plan.Home, legacyBackupPrefix, 0, now)
	if err != nil {
		return *report, err
	}
	report.Backup = b.dir
	log.Info().Str("home", plan.Home).Str("backup", b.dir).Msg("upgrading the Yishan home")
	err = runSteps(ctx, plan, b, report)
	if err == nil {
		// Not converted memory files do not stop the upgrade; the marker
		// lists them for a retry.
		convertMemory(ctx, plan.Home, b, report)
		moveProjectEntries(ctx, plan.Home, b, report)
		err = writeMarker(plan.Home, Marker{
			Layout: CurrentLayout, UpgradedFrom: legacyBackupPrefix, UpgradedAt: now.UTC(), Backup: b.relDir(),
			Problems: report.Failed,
		})
	}
	report.Err = err
	writeReport(b, report)
	if err != nil {
		return *report, fmt.Errorf("upgrade %s (the backup is in %s): %w", plan.Home, b.dir, err)
	}
	return *report, nil
}

// retry converts the memory files and moves the project entries an upgrade
// could not, with a backup of its own, and records what is still not done.
func retry(ctx context.Context, home string, marker Marker, now time.Time) (Report, error) {
	report := &Report{Home: home, Status: StatusRetried}
	lock, err := takeHome(home)
	if err != nil {
		return *report, err
	}
	defer lock.Release()
	b, err := newBackup(home, "retry", CurrentLayout, now)
	if err != nil {
		return *report, err
	}
	report.Backup = b.dir
	if report.Err = b.save(markerPath(home)); report.Err == nil {
		convertMemory(ctx, home, b, report)
		moveProjectEntries(ctx, home, b, report)
		marker.Problems = report.Failed
		report.Err = writeMarker(home, marker)
	}
	writeReport(b, report)
	return *report, report.Err
}

func writeReport(b *backup, report *Report) {
	path := filepath.Join(b.dir, reportFileName)
	if err := os.WriteFile(path, []byte(report.Markdown()), 0o600); err != nil {
		log.Warn().Err(err).Msg("upgrade: the report was not written")
	}
}

// runSteps runs the steps in order and stops at the first that fails.
func runSteps(ctx context.Context, plan Plan, b *backup, report *Report) error {
	steps := []struct {
		name string
		run  func() error
	}{
		{"back up", func() error { return backUp(plan, b) }},
		{"move to the current layout", func() error { return applyLayout(plan.Home, plan.Moves, report) }},
		{"migrate the database", func() error { return migrateDatabase(plan.Home, report) }},
		{"move the task contexts", func() error { return moveTaskContexts(plan.Home, plan.TaskContexts, report) }},
	}
	for _, step := range steps {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := step.run(); err != nil {
			return fmt.Errorf("%s: %w", step.name, err)
		}
	}
	return nil
}

// releaser is a held daemon lock.
type releaser interface{ Release() }

// takeHome stops every daemon of the home, of any layout, and takes the
// daemon lock so none starts while the upgrade runs.
func takeHome(home string) (releaser, error) {
	runDir := filepath.Join(home, config.RunDirName)
	for _, dir := range append([]string{runDir}, legacySourceDirs(home)...) {
		if !exists(dir) {
			continue
		}
		if err := daemonctl.StopIn(dir, stopTimeout); err != nil {
			return nil, err
		}
	}
	lock, err := daemonruntime.AcquireLock(daemonruntime.LockFilePathForState(
		filepath.Join(runDir, daemonruntime.StateFileName)))
	if err != nil {
		return nil, fmt.Errorf("lock the Yishan home: %w", err)
	}
	return lock, nil
}

// backUp copies everything the later steps change, and records what they
// create, before any of them runs.
func backUp(plan Plan, b *backup) error {
	created := append([]string(nil), plan.absentDirs...)
	for _, move := range plan.Moves {
		if err := b.save(move.From...); err != nil {
			return err
		}
		for _, to := range move.To {
			if !exists(to) && !insideAny(to, plan.absentDirs) {
				created = append(created, to)
			}
		}
	}
	if plan.LegacyMemoryDir != "" {
		if err := b.save(plan.LegacyMemoryDir); err != nil {
			return err
		}
	}
	if len(plan.TaskContexts) > 0 {
		if err := b.save(plan.TaskContexts...); err != nil {
			return err
		}
		tasks := filepath.Join(plan.Home, config.DataDirName, localtask.TasksDirName)
		if !exists(tasks) && !insideAny(tasks, plan.absentDirs) {
			created = append(created, tasks)
		}
	}
	return b.created(created...)
}

// migrateDatabase applies the database migrations of this build, when the
// home has a database.
func migrateDatabase(home string, report *Report) error {
	dataDir := filepath.Join(home, config.DataDirName)
	if !exists(filepath.Join(dataDir, "yishan.db")) {
		return nil
	}
	database, err := sqlite.Open(dataDir)
	if err != nil {
		return err
	}
	defer func() { _ = database.Close() }() // migrations are committed one by one
	if err := sqlite.Migrate(database); err != nil {
		return err
	}
	report.done("migrated the database")
	return nil
}

func insideAny(path string, dirs []string) bool {
	for _, dir := range dirs {
		if _, ok := relInside(dir, path); ok {
			return true
		}
	}
	return false
}
