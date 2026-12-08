package upgrade

import (
	"fmt"
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layout1"
	"yishan/apps/cli/internal/upgrade/layouts/layout2"
)

// MinSupportedLayout is the oldest layout this build upgrades: the layout
// the earliest step it still has starts from. Steps are kept by default; one
// is removed only when keeping it costs something, and MinSupportedLayout
// then rises. A brand-new home is marked whatever its value (fresh.go).
const MinSupportedLayout = 0

// lastReleaseForOlderHomes is the last release that still upgrades a home
// older than MinSupportedLayout, which such a home must install first. It is
// empty while no step was removed.
const lastReleaseForOlderHomes = ""

// support is the range of layouts Check upgrades: MinSupportedLayout and the
// release an older home installs first. Tests swap it together with steps.
var support = supportRange{minLayout: MinSupportedLayout, install: lastReleaseForOlderHomes}

type supportRange struct {
	minLayout int
	install   string
}

// steps are the layout steps of this build, by To; each lives in its own
// package under layouts/. CurrentLayout is the To of the last one.
var steps = []layouts.Step{layout1.Step, layout2.Step}

// daemonRunDirs are the directories where a daemon of any layout this build
// upgrades keeps its run state.
func daemonRunDirs(home string) []string {
	dirs := []string{filepath.Join(home, config.RunDirName)}
	for _, step := range steps {
		if step.RunDirs != nil {
			dirs = append(dirs, step.RunDirs(home)...)
		}
	}
	return dirs
}

// releaseOf names the Yishan version that wrote a home of layout, which the
// step from it records.
func releaseOf(layout int) string {
	for _, step := range steps {
		if step.To == layout+1 {
			return step.FromRelease
		}
	}
	return fmt.Sprintf("layout%d", layout)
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
