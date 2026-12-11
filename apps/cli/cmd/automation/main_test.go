package automation

import (
	"os"
	"testing"

	"yishan/apps/cli/cmd/cmdtest"
)

// TestMain keeps the tests of this package away from the user's Yishan home.
func TestMain(m *testing.M) {
	os.Exit(cmdtest.IsolateHome(m))
}
