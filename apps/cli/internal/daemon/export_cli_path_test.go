package daemon

import (
	"os"
	"testing"
)

func TestExportCLIPathLeavesTheDesktopOverrideAlone(t *testing.T) {
	t.Setenv("YISHAN_DAEMON_CLI_PATH", "")
	t.Setenv("YISHAN_CLI_PATH", "")

	exportCLIPath()

	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	if got := os.Getenv("YISHAN_DAEMON_CLI_PATH"); got != executable {
		t.Fatalf("YISHAN_DAEMON_CLI_PATH = %q, want %q", got, executable)
	}
	// The desktop reads YISHAN_CLI_PATH as a manual override, so a dev desktop
	// started from this daemon's terminal must not see it.
	if got := os.Getenv("YISHAN_CLI_PATH"); got != "" {
		t.Fatalf("YISHAN_CLI_PATH = %q, want it unset", got)
	}
}
