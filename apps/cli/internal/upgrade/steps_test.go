package upgrade

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

func TestStepsRunFromMinSupportedLayoutToCurrentLayout(t *testing.T) {
	if steps[0].To-1 != MinSupportedLayout || steps[len(steps)-1].To != CurrentLayout {
		t.Fatalf("steps go to %d..%d, want %d..%d", steps[0].To-1, steps[len(steps)-1].To,
			MinSupportedLayout, CurrentLayout)
	}
	for i, step := range steps {
		if step.Release == "" || step.FromRelease == "" {
			t.Fatalf("step %d = %+v: every step names its release and the one it upgrades from", i, step)
		}
		if i > 0 && (step.To != steps[i-1].To+1 || step.FromRelease != steps[i-1].Release) {
			t.Fatalf("step %d = %+v follows %+v: a step starts where the one before ends", i, step, steps[i-1])
		}
	}
	if MinSupportedLayout > 0 && lastReleaseForOlderHomes == "" {
		t.Fatal("a removed step needs the last release that still has it")
	}
}

func TestCheckSupportedRefusesAnOlderLayout(t *testing.T) {
	if err := checkSupported(1, 1, "0.30"); err != nil {
		t.Fatalf("layout 1 with minimum 1: %v", err)
	}
	err := checkSupported(0, 1, "0.30")
	var unsupported *UnsupportedLayoutError
	if !errors.As(err, &unsupported) || unsupported.Layout != 0 ||
		!strings.Contains(err.Error(), "install Yishan 0.30") {
		t.Fatalf("checkSupported(0, 1) = %v", err)
	}
}

func TestDryRunChangesNothing(t *testing.T) {
	cases := map[string]func(t *testing.T, userHome string) string{
		"0.27 home": func(t *testing.T, userHome string) string {
			home := filepath.Join(userHome, ".yishan")
			layouttest.WriteLegacyHome(t, home, layouttest.WriteClone(t, filepath.Join(userHome, "code", "app")))
			return home
		},
		"layout 1 home": writeLayout1Home,
	}
	for name, write := range cases {
		t.Run(name, func(t *testing.T) {
			userHome := layouttest.UserHome(t)
			home := write(t, userHome)
			before := snapshot(t, userHome)

			plan, err := Check(home)

			if err != nil || plan.UpToDate || plan.Fresh() || len(plan.Steps) == 0 {
				t.Fatalf("Check = %+v, %v", plan, err)
			}
			if after := snapshot(t, userHome); !maps.Equal(before, after) {
				t.Fatalf("Check changed the home:\nbefore %v\nafter  %v",
					slices.Sorted(maps.Keys(before)), slices.Sorted(maps.Keys(after)))
			}
		})
	}
}

// fakePlan is a step that changes something and fails when err is set.
type fakePlan struct{ err error }

func (fakePlan) Empty() bool        { return false }
func (fakePlan) Describe() []string { return []string{"change something"} }
func (p fakePlan) Apply(_ context.Context, _ layouts.Backup, report layouts.Report) error {
	if p.err != nil {
		report.Fail("%v", p.err)
	} else {
		report.Done("changed something")
	}
	return p.err
}

func fakeStep(to int, from string, err error) layouts.Step {
	return layouts.Step{To: to, Release: fmt.Sprintf("r%d", to), FromRelease: from,
		Plan: func(string) (layouts.StepPlan, error) { return fakePlan{err: err}, nil }}
}

func TestRunStopsAtTheLastStepThatFinished(t *testing.T) {
	saved := steps
	t.Cleanup(func() { steps = saved })
	steps = []layouts.Step{fakeStep(1, "r0", nil), fakeStep(2, "r1", errors.New("the disk is full"))}
	home := t.TempDir()
	layouttest.WriteFile(t, filepath.Join(home, "profiles", "default", "daemon.id"), "node-1") // older data

	_, err := Run(t.Context(), home, Options{Now: func() time.Time { return upgradeTime }})

	if err == nil || !strings.Contains(err.Error(), "layout 2: the disk is full") ||
		!strings.Contains(err.Error(), "r0-20261205-153000") {
		t.Fatalf("Run error = %v, want the failed step and the backup named", err)
	}
	if marker, ok, _ := ReadMarker(home); !ok || marker.Layout != 1 || marker.UpgradedFrom != "r0" {
		t.Fatalf("marker = %+v, %t; want layout 1, the last step that finished", marker, ok)
	}
	report := layouttest.ReadFile(t, filepath.Join(home, BackupsDirName, "r0-20261205-153000", "report.md"))
	if !strings.Contains(report, "**Failed:**") || !strings.Contains(report, "changed something") {
		t.Fatalf("report = %q", report)
	}
}
