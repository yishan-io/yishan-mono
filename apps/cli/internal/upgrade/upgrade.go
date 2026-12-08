// Package upgrade brings a Yishan home to the layout this build reads, once,
// before the daemon starts. The layout is a number in the home marker that
// rises by one whenever files of the home move or change format; each
// layout step turns layout N-1 into N. The upgrade runs the steps a home
// needs in order, backs up what they change, writes the marker after each
// one and leaves a report. Restore puts a backed-up home back.
//
// This package is the framework: marker, plan, backup, report, restore and
// the daemon lock. The steps live in layouts/layoutN, one package each, and
// steps.go lists them. It is a long-lived mechanism: a later release that
// moves files of the home adds a step. Steps are kept by default; when one
// is removed, MinSupportedLayout rises with it. Schema changes belong in
// sqlite migrations, not here.
package upgrade

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/rs/zerolog/log"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade/layouts"
)

// stopTimeout bounds the wait for a running daemon to exit.
const stopTimeout = 10 * time.Second

// Plan is what an upgrade of a home would do.
type Plan struct {
	Home string
	// Layout is the layout the home has now.
	Layout int
	// UpToDate is true when the home has the current layout: nothing to do.
	UpToDate bool
	// Steps are the layout steps the home needs, in order. A step after
	// the first is planned on the home as it is now; the upgrade plans it
	// again once the steps before it ran.
	Steps     []PlannedStep
	marker    Marker
	hasMarker bool
}

// PlannedStep is one layout step of a plan.
type PlannedStep struct {
	To      int
	Release string
	Plan    layouts.StepPlan
	step    layouts.Step
}

// Fresh reports whether the home holds nothing a step changes: the upgrade
// only writes the marker.
func (p Plan) Fresh() bool {
	if p.UpToDate {
		return false
	}
	for _, step := range p.Steps {
		if !step.Plan.Empty() {
			return false
		}
	}
	return true
}

// Check plans the upgrade of home and changes nothing. A home without a
// marker and without data of an older release is fresh. A home older than
// MinSupportedLayout gets an *UnsupportedLayoutError.
func Check(home string) (Plan, error) {
	plan := Plan{Home: home}
	marker, ok, err := ReadMarker(home)
	if err != nil {
		return plan, err
	}
	plan.marker, plan.hasMarker, plan.Layout = marker, ok, marker.Layout
	if plan.Layout >= CurrentLayout {
		plan.UpToDate = true
		return plan, nil
	}
	if !ok && !holdsOlderData(home) {
		return plan, nil // brand new: no step to plan, whichever steps this build has
	}
	if err := checkSupported(plan.Layout, support.minLayout, support.install); err != nil {
		return plan, err
	}
	for _, step := range steps {
		if step.To <= plan.Layout {
			continue
		}
		stepPlan, err := step.Plan(home)
		if err != nil {
			return plan, fmt.Errorf("plan layout %d: %w", step.To, err)
		}
		plan.Steps = append(plan.Steps, PlannedStep{To: step.To, Release: step.Release, Plan: stepPlan, step: step})
	}
	return plan, nil
}

// Options adjust Run.
type Options struct {
	// Now dates the backup and the marker; nil means time.Now.
	Now func() time.Time
	// Retry does again, on an upgraded home, what the upgrade listed as
	// problems.
	Retry bool
}

// Run upgrades home when it needs it. A home with the current layout costs
// one read of the marker. A step that fails stops the upgrade with the
// marker at the last layout reached and an error that names the backup; the
// next Run goes on from there.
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
	case plan.Fresh():
		marker := plan.marker
		if !plan.hasMarker {
			marker = Marker{UpgradedAt: now().UTC()}
		}
		marker.Layout = CurrentLayout
		return Report{Home: home, Status: StatusFresh, Failed: marker.Problems}, writeMarker(home, marker)
	}
	return upgrade(ctx, plan, now())
}

// upgrade runs the planned steps under one backup, named after the release
// the home comes from, and writes the marker after each step.
func upgrade(ctx context.Context, plan Plan, now time.Time) (Report, error) {
	report := &Report{Home: plan.Home, Status: StatusUpgraded}
	lock, err := takeHome(plan.Home)
	if err != nil {
		return *report, err
	}
	defer lock.Release()
	from := releaseOf(plan.Layout)
	b, err := newBackup(plan.Home, from, plan.Layout, now)
	if err != nil {
		return *report, err
	}
	report.Backup = b.dir
	log.Info().Str("home", plan.Home).Str("backup", b.dir).Msg("upgrading the Yishan home")
	if err = backUpMarker(b, plan.Home, plan.hasMarker); err == nil {
		err = runPlannedSteps(ctx, plan, b, report, Marker{
			UpgradedFrom: from, UpgradedAt: now.UTC(), Backup: b.relDir(), Problems: plan.marker.Problems,
		})
	}
	report.Err = err
	writeReport(b, report)
	if err != nil {
		return *report, fmt.Errorf("upgrade %s (the backup is in %s): %w", plan.Home, b.dir, err)
	}
	return *report, nil
}

// runPlannedSteps applies the steps in order and writes marker, at each
// step's layout and with the problems so far, after each one.
func runPlannedSteps(ctx context.Context, plan Plan, b *backup, report *Report, marker Marker) error {
	earlier := marker.Problems
	for i, planned := range plan.Steps {
		if err := ctx.Err(); err != nil {
			return err
		}
		stepPlan := planned.Plan
		if i > 0 { // the steps before changed the home
			var err error
			if stepPlan, err = planned.step.Plan(plan.Home); err != nil {
				return fmt.Errorf("plan layout %d: %w", planned.To, err)
			}
		}
		if err := stepPlan.Apply(ctx, b, stepReport{report}); err != nil {
			return fmt.Errorf("layout %d: %w", planned.To, err)
		}
		marker.Layout = planned.To
		marker.Problems = append(append([]string(nil), earlier...), report.Failed...)
		if err := writeMarker(plan.Home, marker); err != nil {
			return err
		}
	}
	return nil
}

// backUpMarker keeps the marker as it was, so a restore writes back the
// layout before the upgrade; a home without one gets it recorded as
// created.
func backUpMarker(b *backup, home string, hasMarker bool) error {
	if hasMarker {
		return b.Save(markerPath(home))
	}
	return b.Created(markerPath(home))
}

// retry does again what the steps listed as problems, with a backup of its
// own, and records what is still not done.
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
	if report.Err = backUpMarker(b, home, true); report.Err == nil {
		for _, step := range steps {
			if step.Retry != nil {
				step.Retry(ctx, home, b, stepReport{report})
			}
		}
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

// releaser is a held daemon lock.
type releaser interface{ Release() }

// takeHome stops every daemon of the home, of any layout, and takes the
// daemon lock so none starts while the upgrade runs.
func takeHome(home string) (releaser, error) {
	if err := stopDaemons(home); err != nil {
		return nil, err
	}
	runDir := filepath.Join(home, config.RunDirName)
	lock, err := daemonruntime.AcquireLock(daemonruntime.LockFilePathForState(
		filepath.Join(runDir, daemonruntime.StateFileName)))
	if err != nil {
		return nil, fmt.Errorf("lock the Yishan home: %w", err)
	}
	return lock, nil
}
