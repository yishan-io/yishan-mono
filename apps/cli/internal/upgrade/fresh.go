package upgrade

import (
	"path/filepath"

	"yishan/apps/cli/internal/upgrade/layouts"
)

// layout0Paths are the paths, relative to the home, that only Yishan 0.27
// and older (layout 0) wrote: a home without a marker that holds none of them
// is brand new. Every release from 0.28 on writes the marker before its
// daemon writes anything, so a newer home without a marker never holds them.
// The list is frozen like layout 0 itself; it does not depend on the steps,
// which may be removed. Before its first upgrade a new home is missing,
// empty, or holds only what the desktop wrote, such as
// daemon.settings.json; data/ is left out because writing the marker
// creates it.
var layout0Paths = []string{
	"profiles",
	"accounts",
	"yishan.db",
	"yishan.db-wal",
	"yishan.db-shm",
	"credential.yaml",
	"token-usage-model-pricing.json",
	"task-templates.json",
	"browser-history.jsonl",
	"memory",
	"contexts",
	filepath.Join("data", "yishan.db"),
}

// holdsOlderData reports whether home, which has no marker, holds data of
// Yishan 0.27 or older.
func holdsOlderData(home string) bool {
	for _, path := range layout0Paths {
		if layouts.Exists(filepath.Join(home, path)) {
			return true
		}
	}
	return false
}
