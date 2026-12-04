package daemon

import (
	"os"
	"path/filepath"
	"testing"
)

func TestExportYishanHomeCleansACustomHome(t *testing.T) {
	custom := filepath.Join(t.TempDir(), "yishan-dev")
	t.Setenv("YISHAN_HOME", custom+string(filepath.Separator)+"."+string(filepath.Separator))

	exportYishanHome()

	if got := os.Getenv("YISHAN_HOME"); got != custom {
		t.Fatalf("YISHAN_HOME = %q, want %q", got, custom)
	}
}

func TestExportYishanHomeLeavesTheDefaultHomeUnset(t *testing.T) {
	t.Setenv("YISHAN_HOME", "")

	exportYishanHome()

	if got := os.Getenv("YISHAN_HOME"); got != "" {
		t.Fatalf("YISHAN_HOME = %q, want it unset", got)
	}
}
