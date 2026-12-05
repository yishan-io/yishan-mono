// Package upgrade turns a Yishan 0.27 home into the 0.28 layout, once, before
// the daemon starts. It backs up what it changes, runs every one-time step in
// a fixed order and then writes the home marker. Restore puts a backed-up
// home back.
//
// It is a one-off for the 0.28 release and is removed in 0.30, together with
// the yishan upgrade command and daemonctl.StopIn. Schema changes of later
// releases belong in sqlite migrations, not here.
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
	// absentDirs are the layout 1 directories the home does not have yet.
	absentDirs []string
}

// Fresh reports whether the home holds nothing of an older layout: the
// upgrade only writes the marker.
func (p Plan) Fresh() bool {
	return !p.UpToDate && len(p.Moves) == 0 && p.LegacyMemoryDir == ""
}

// Check plans the upgrade of home and changes nothing.
func Check(home string) (Plan, error) {
	plan := Plan{Home: home}
	marker, ok, err := ReadMarker(home)
	if err != nil {
		return plan, err
	}
	if ok && marker.Layout >= CurrentLayout {
		plan.UpToDate = true
		return plan, nil
	}
	if plan.Moves, err = planLayout(home); err != nil {
		return plan, err
	}
	plan.LegacyMemoryDir = legacyMemoryDir(home)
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
	case plan.UpToDate:
		return Report{Home: home, Status: StatusUpToDate}, nil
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
		err = writeMarker(plan.Home, Marker{
			Layout: CurrentLayout, UpgradedFrom: legacyBackupPrefix, UpgradedAt: now.UTC(), Backup: b.relDir(),
		})
	}
	report.Err = err
	reportPath := filepath.Join(b.dir, reportFileName)
	if writeErr := os.WriteFile(reportPath, []byte(report.Markdown()), 0o600); writeErr != nil {
		log.Warn().Err(writeErr).Msg("upgrade: the report was not written")
	}
	if err != nil {
		return *report, fmt.Errorf("upgrade %s (the backup is in %s): %w", plan.Home, b.dir, err)
	}
	return *report, nil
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
