package service

import (
	"fmt"
	"os"
	"testing"
)

// TestMain points HOME at a temporary directory: worktree and context paths
// live under the home directory, and tests must not create them in the real
// ~/.yishan.
func TestMain(m *testing.M) {
	home, err := os.MkdirTemp("", "workspace-service-home-*")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := os.Setenv("HOME", home); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := os.Unsetenv("YISHAN_HOME"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	code := m.Run()
	_ = os.RemoveAll(home)
	os.Exit(code)
}
