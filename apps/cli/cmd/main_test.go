package cmd

import (
	"fmt"
	"os"
	"testing"

	"yishan/apps/cli/internal/platform/config"
)

// TestMain points the Yishan home at a temporary directory, so no test of
// this package can reach the user's real home: stopDaemon, for one, reads
// the daemon state file there and stops the running daemon.
func TestMain(m *testing.M) {
	os.Exit(runIsolated(m))
}

func runIsolated(m *testing.M) int {
	home, err := os.MkdirTemp("", "yishan-cmd-test-home-")
	if err != nil {
		fmt.Fprintf(os.Stderr, "create test home: %v\n", err)
		return 1
	}
	defer func() { _ = os.RemoveAll(home) }()
	if err := os.Setenv(config.HomeEnvKey, home); err != nil {
		fmt.Fprintf(os.Stderr, "set %s: %v\n", config.HomeEnvKey, err)
		return 1
	}
	return m.Run()
}
