package contextlink

import (
	"fmt"
	"os"
	"testing"
)

// TestMain runs the tests in the default Yishan home: a YISHAN_HOME inherited
// from a terminal of another home would stop the links to the temp worktrees.
func TestMain(m *testing.M) {
	if err := os.Unsetenv("YISHAN_HOME"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	os.Exit(m.Run())
}
