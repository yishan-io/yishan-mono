package upgrade

import (
	"context"
	"fmt"
)

// legacyRelease names the Yishan versions before the marker, layout 0.
const legacyRelease = "0.27"

// MinSupportedLayout is the oldest layout this build upgrades: the layout
// the earliest step it still has starts from. A step is removed once the
// release after its own has shipped; MinSupportedLayout then rises.
const MinSupportedLayout = 0

// lastReleaseForOlderHomes is the last release that still upgrades a home
// older than MinSupportedLayout, which such a home must install first. It is
// empty while no step was removed.
const lastReleaseForOlderHomes = ""

// StepPlan is what one layout step would do to a home. Planning only reads.
type StepPlan interface {
	// Empty reports whether the home holds nothing this step changes: the
	// step only raises the layout in the marker.
	Empty() bool
	// Describe lists what the step does, one line each, for a dry run.
	Describe() []string
	// apply runs the step. It backs up what it changes first. An error
	// stops the upgrade before the marker reaches the step's layout;
	// problems that do not stop it go into the report.
	apply(ctx context.Context, b *backup, report *Report) error
}

// layoutStep turns a home of layout To-1 into layout To.
type layoutStep struct {
	To int
	// Release is the Yishan version that introduced layout To.
	Release string
	Plan    func(home string) (StepPlan, error)
	// Retry does again what an earlier run of the step left in the
	// marker's problems; nil when the step leaves none.
	Retry func(ctx context.Context, home string, b *backup, report *Report)
}

// steps are the layout steps of this build, by To. CurrentLayout is the To
// of the last one.
var steps = []layoutStep{
	{To: 1, Release: "0.28", Plan: planLayout1, Retry: convertMemory},
	{To: 2, Release: "0.30", Plan: planLayout2, Retry: retryLayout2},
}

// releaseOf names the Yishan version that wrote a home of layout.
func releaseOf(layout int) string {
	for _, step := range steps {
		if step.To == layout {
			return step.Release
		}
	}
	return legacyRelease
}

// UnsupportedLayoutError refuses a home older than MinSupportedLayout. The
// home is left unchanged.
type UnsupportedLayoutError struct {
	Layout int
	// Install is the release that still upgrades the home.
	Install string
}

func (e *UnsupportedLayoutError) Error() string {
	return fmt.Sprintf("the Yishan home has layout %d, which this version no longer upgrades: "+
		"install Yishan %s and start it once, then install this version again", e.Layout, e.Install)
}

// checkSupported refuses a layout below minLayout.
func checkSupported(layout, minLayout int, install string) error {
	if layout < minLayout {
		return &UnsupportedLayoutError{Layout: layout, Install: install}
	}
	return nil
}
