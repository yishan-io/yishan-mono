package runtime

import (
	"path/filepath"
	"testing"
)

func TestDaemonLogFilePath_UsesDaemonLogInLogDir(t *testing.T) {
	home := t.TempDir()
	t.Setenv("YISHAN_HOME", home)
	got, err := DaemonLogFilePath()
	if err != nil {
		t.Fatalf("DaemonLogFilePath: %v", err)
	}
	if want := filepath.Join(home, "logs", "daemon.log"); got != want {
		t.Fatalf("DaemonLogFilePath() = %q, want %q", got, want)
	}
}
