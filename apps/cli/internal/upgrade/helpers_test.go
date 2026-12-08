package upgrade

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

var upgradeTime = layouttest.Time

func runUpgrade(t *testing.T, home string) Report {
	t.Helper()
	report, err := Run(t.Context(), home, Options{Now: func() time.Time { return upgradeTime }})
	if err != nil {
		t.Fatal(err)
	}
	return report
}

// snapshot reads every file of home outside backups/.
func snapshot(t *testing.T, home string) map[string]string {
	t.Helper()
	return layouttest.Snapshot(t, home)
}
