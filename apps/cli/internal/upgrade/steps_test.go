package upgrade

import (
	"errors"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"testing"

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
