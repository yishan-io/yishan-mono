package upgrade

import (
	"errors"
	"maps"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

// withoutLayout0Step makes the build look like one that removed the step
// from layout 0: its steps start at layout 1, and 0.29 is the last release
// that still upgrades a layout 0 home. The fake step changes something, so a
// home that gets it planned is not fresh.
func withoutLayout0Step(t *testing.T) {
	t.Helper()
	savedSteps, savedSupport := steps, support
	t.Cleanup(func() { steps, support = savedSteps, savedSupport })
	steps = []layouts.Step{fakeStep(CurrentLayout, "r1", nil)}
	support = supportRange{minLayout: 1, install: "0.29"}
}

func TestRunMarksABrandNewHomeWhenLayout0IsNoLongerSupported(t *testing.T) {
	cases := map[string]func(t *testing.T, home string){
		"missing home": func(*testing.T, string) {},
		"empty home":   func(t *testing.T, home string) { mkdir(t, home) },
		"desktop settings": func(t *testing.T, home string) {
			layouttest.WriteFile(t, filepath.Join(home, "daemon.settings.json"), `{"quitOnExit":true}`)
		},
		"interrupted marker write": func(t *testing.T, home string) { mkdir(t, filepath.Join(home, "data")) },
	}
	for name, write := range cases {
		t.Run(name, func(t *testing.T) {
			withoutLayout0Step(t)
			home := filepath.Join(t.TempDir(), ".yishan")
			write(t, home)
			before := snapshotIfExists(t, home)

			plan, err := Check(home)
			if err != nil || !plan.Fresh() || len(plan.Steps) != 0 {
				t.Fatalf("Check = %+v, %v; want a fresh plan", plan, err)
			}
			if after := snapshotIfExists(t, home); !maps.Equal(before, after) {
				t.Fatalf("Check changed the home: before %v, after %v", before, after)
			}
			report := runUpgrade(t, home)

			marker, ok, err := ReadMarker(home)
			if report.Status != StatusFresh || err != nil || !ok || marker.Layout != CurrentLayout {
				t.Fatalf("Run = %+v; marker = %+v, %t, %v; want fresh at layout %d",
					report, marker, ok, err, CurrentLayout)
			}
		})
	}
}

func TestRunRefusesALayout0HomeWhenLayout0IsNoLongerSupported(t *testing.T) {
	cases := map[string]func(t *testing.T, userHome, home string){
		"0.27 home": func(t *testing.T, userHome, home string) {
			layouttest.WriteLegacyHome(t, home, layouttest.WriteClone(t, filepath.Join(userHome, "code", "app")))
		},
	}
	for _, path := range layout0Paths {
		cases[path] = func(t *testing.T, _, home string) {
			layouttest.WriteFile(t, filepath.Join(home, path), "older data")
		}
	}
	for name, write := range cases {
		t.Run(name, func(t *testing.T) {
			withoutLayout0Step(t)
			userHome := layouttest.UserHome(t)
			home := filepath.Join(userHome, ".yishan")
			write(t, userHome, home)
			before := layouttest.Snapshot(t, userHome)

			_, checkErr := Check(home)
			_, runErr := Run(t.Context(), home, Options{})

			for _, err := range []error{checkErr, runErr} {
				var unsupported *UnsupportedLayoutError
				if !errors.As(err, &unsupported) || unsupported.Layout != 0 || unsupported.Install != "0.29" {
					t.Fatalf("error = %v, want an UnsupportedLayoutError for layout 0 naming 0.29", err)
				}
			}
			if after := layouttest.Snapshot(t, userHome); !maps.Equal(before, after) {
				t.Fatalf("the refused home changed:\nbefore %v\nafter  %v", before, after)
			}
		})
	}
}

func mkdir(t *testing.T, dir string) {
	t.Helper()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
}

// snapshotIfExists reads the files of home, or returns nil when it does not
// exist.
func snapshotIfExists(t *testing.T, home string) map[string]string {
	t.Helper()
	if !layouts.Exists(home) {
		return nil
	}
	return snapshot(t, home)
}
